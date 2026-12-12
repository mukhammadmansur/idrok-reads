#!/usr/bin/env python3
"""
generate_image.py — IdrokReads illustration generator.

Generates one illustration with Google's Gemini image API ("Nano Banana") and
writes it straight to disk. Standard library only: no pip install required.

USAGE
    python scripts/generate_image.py --prompt "TEXT" --out PATH
    python scripts/generate_image.py --prompt "TEXT" --refs A.png B.png --out PATH

OPTIONS
    --prompt TEXT      Required. Full scene description (see docs/style-guide.md).
    --refs PATH ...    Zero or more reference images (character sheet, location
                       reference, key-object reference). Strongly recommended —
                       references are what hold character/location consistency.
    --aspect RATIO     Aspect ratio, default "16:9" (page spread).
                       Allowed: 1:1 2:3 3:2 3:4 4:3 9:16 16:9 21:9 1:4 4:1 1:8 8:1
    --out PATH         Required. Output file. Parent folders are created.
                       Extension picks the format: .png -> PNG, .jpg/.jpeg -> JPEG.
    --model NAME       Default "gemini-nano-banana-3".
    --size SIZE        Default "2K". One of 1K 2K 4K 8K (8K needs Nano Banana 3).
    --timeout SECONDS  HTTP timeout, default 300.

ENVIRONMENT
    GEMINI_API_KEY     Read from the process environment first, then from a
    (or GOOGLE_API_KEY) .env file (searched from the repository root upward).
                       Get a key at https://aistudio.google.com/apikey
                       Never commit a real key — .env is git-ignored.

EXAMPLES
    # Page scene with both reference sheets
    python scripts/generate_image.py `
      --prompt "Authentic hand-drawn watercolor and colored pencil children's book illustration, warm cream textured paper edges, limited earthy palette: Ali stepping into Usta Bobo's workshop, window on the left, workbench with drawers and a terracotta plant pot on the right edge, three wall clocks, kitchen doorway on the right. No text, no lettering, no watermark." `
      --refs public/art/soatsoz-ustxonasi/characters.png public/art/soatsoz-ustxonasi/workshop.png `
      --aspect 16:9 `
      --out public/art/soatsoz-ustxonasi/page-01.png

    # Cover (1:1)
    python scripts/generate_image.py --prompt "..." --out public/art/soatsoz-ustxonasi/cover.png --aspect 1:1

NOTES
    * Output images carry Google's SynthID watermark.
    * Keep the prompt inside docs/style-guide.md and pass docs/characters.md
      references — the style guide and story bible outrank the prompt.
    * On failure the API's error body is printed verbatim for debugging.
"""

from __future__ import annotations

import argparse
import base64
import json
import mimetypes
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

API_URL = "https://generativelanguage.googleapis.com/v1beta/interactions"
API_REVISION = "2026-05-20"
DEFAULT_MODEL = "gemini-nano-banana-3"
DEFAULT_ASPECT = "16:9"
DEFAULT_SIZE = "2K"
DEFAULT_TIMEOUT = 300
ALLOWED_ASPECTS = {
    "1:1", "2:3", "3:2", "3:4", "4:3", "9:16", "16:9", "21:9",
    "1:4", "4:1", "1:8", "8:1",
}
ALLOWED_SIZES = {"1K", "2K", "4K", "8K"}
REPO_ROOT = Path(__file__).resolve().parent.parent


# --------------------------------------------------------------------------
# configuration
# --------------------------------------------------------------------------
def load_env_file(path: Path) -> None:
    """Merge KEY=VALUE pairs from a .env file. Existing env vars win."""
    if not path.is_file():
        return
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except OSError as exc:
        print(f"warning: could not read {path}: {exc}", file=sys.stderr)
        return
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


def find_dotenv() -> Path | None:
    """Look for .env starting at the repository root, then walking up."""
    directory = REPO_ROOT
    for _ in range(6):
        candidate = directory / ".env"
        if candidate.is_file():
            return candidate
        parent = directory.parent
        if parent == directory:
            break
        directory = parent
    return None


def get_api_key() -> str:
    dotenv = find_dotenv()
    if dotenv:
        load_env_file(dotenv)
    for name in ("GEMINI_API_KEY", "GOOGLE_API_KEY"):
        value = os.environ.get(name, "").strip()
        if value:
            return value
    hint = dotenv or (REPO_ROOT / ".env")
    sys.exit(
        "error: no API key found.\n"
        "  Set GEMINI_API_KEY in the environment, or add it to "
        f"{hint} (see .env.example).\n"
        "  Get a key at https://aistudio.google.com/apikey"
    )
    raise AssertionError  # unreachable; keeps the type checker happy


# --------------------------------------------------------------------------
# request building
# --------------------------------------------------------------------------
def mime_for_output(path: Path) -> str:
    suffix = path.suffix.lower()
    if suffix in {".jpg", ".jpeg"}:
        return "image/jpeg"
    if suffix in {".png", ".webp", ""}:
        return "image/png"
    return "image/png"


def read_reference(path: Path) -> dict:
    if not path.is_file():
        sys.exit(f"error: reference image not found: {path}")
    mime, _ = mimetypes.guess_type(str(path))
    if not mime or not mime.startswith("image/"):
        sys.exit(f"error: cannot determine image type of reference: {path}")
    data = base64.b64encode(path.read_bytes()).decode("ascii")
    return {"type": "image", "mime_type": mime, "data": data}


def build_request(args: argparse.Namespace, api_key: str, out_mime: str) -> dict:
    parts: list[dict] = [{"type": "text", "text": args.prompt}]
    for ref in args.refs:
        parts.append(read_reference(Path(ref)))
    return {
        "model": args.model,
        "input": parts,
        "response_format": {
            "type": "image",
            "mime_type": out_mime,
            "aspect_ratio": args.aspect,
            "image_size": args.size,
        },
        # api key travels in a header, never in the body
        "_api_key": api_key,
    }


# --------------------------------------------------------------------------
# transport
# --------------------------------------------------------------------------
def post_json(payload: dict, api_key: str, timeout: int) -> dict:
    body = {k: v for k, v in payload.items() if k != "_api_key"}
    request = urllib.request.Request(
        API_URL,
        data=json.dumps(body).encode("utf-8"),
        method="POST",
        headers={
            "Content-Type": "application/json",
            "x-goog-api-key": api_key,
            "Api-Revision": API_REVISION,
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            raw = response.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        sys.exit(f"error: API returned HTTP {exc.code}\n{detail}")
    except urllib.error.URLError as exc:
        sys.exit(f"error: network failure talking to the Gemini API: {exc.reason}")
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        sys.exit(f"error: API returned non-JSON response:\n{raw[:2000]}")


def extract_image(payload: dict) -> bytes:
    """Pull the generated image out of the response, tolerating shape changes."""
    encoded: list[str] = []

    def take(value: object) -> None:
        if isinstance(value, str) and value.strip():
            encoded.append(value)

    # 1. convenience field: {"output_image": {"data": "..."}}
    output_image = payload.get("output_image")
    if isinstance(output_image, dict):
        take(output_image.get("data"))

    # 2. interactions shape: steps[].content[] where type == "image"
    for step in payload.get("steps") or []:
        if not isinstance(step, dict):
            continue
        for block in step.get("content") or []:
            if isinstance(block, dict) and block.get("type") == "image":
                take(block.get("data"))

    # 3. generateContent shape: candidates[].content.parts[].inlineData
    for candidate in payload.get("candidates") or []:
        if not isinstance(candidate, dict):
            continue
        content = candidate.get("content") or {}
        for part in content.get("parts") or []:
            if not isinstance(part, dict):
                continue
            inline = part.get("inlineData") or part.get("inline_data") or {}
            if isinstance(inline, dict):
                take(inline.get("data"))
            if part.get("type") == "image":
                take(part.get("data"))

    # 4. last resort: any nested {"type": "image", "data": "..."} block
    if not encoded:

        def walk(node: object) -> None:
            if isinstance(node, dict):
                if node.get("type") == "image":
                    take(node.get("data"))
                for value in node.values():
                    walk(value)
            elif isinstance(node, list):
                for item in node:
                    walk(item)

        walk(payload)

    if not encoded:
        sys.exit(
            "error: no image found in the API response:\n"
            + json.dumps(payload, ensure_ascii=False)[:2000]
        )
    raw = "".join(encoded[0].split())
    try:
        return base64.b64decode(raw, validate=True)
    except Exception:
        return base64.b64decode(raw)


# --------------------------------------------------------------------------
# cli
# --------------------------------------------------------------------------
def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="scripts/generate_image.py",
        description="Generate one IdrokReads illustration with the Gemini image API.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "Always read docs/style-guide.md and docs/characters.md first,\n"
            "and pass the character sheet + location reference via --refs."
        ),
    )
    parser.add_argument("--prompt", required=True, help="full scene description")
    parser.add_argument(
        "--refs",
        nargs="*",
        default=[],
        metavar="PATH",
        help="reference images (character sheet, location reference, ...)",
    )
    parser.add_argument(
        "--aspect",
        default=DEFAULT_ASPECT,
        help=f"aspect ratio (default {DEFAULT_ASPECT})",
    )
    parser.add_argument("--out", required=True, help="output file path")
    parser.add_argument("--model", default=DEFAULT_MODEL, help="Gemini image model")
    parser.add_argument(
        "--size",
        default=DEFAULT_SIZE,
        choices=sorted(ALLOWED_SIZES),
        help=f"output resolution (default {DEFAULT_SIZE})",
    )
    parser.add_argument(
        "--timeout", type=int, default=DEFAULT_TIMEOUT, help="HTTP timeout in seconds"
    )
    args = parser.parse_args(argv)

    if args.aspect not in ALLOWED_ASPECTS:
        parser.error(
            f"invalid --aspect {args.aspect!r}; allowed: "
            + " ".join(sorted(ALLOWED_ASPECTS))
        )
    if not args.prompt.strip():
        parser.error("--prompt must not be empty")
    return args


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv if argv is not None else sys.argv[1:])
    api_key = get_api_key()
    out_path = Path(args.out)
    out_mime = mime_for_output(out_path)

    print(
        f"generating {args.aspect} {args.size} -> {out_path} "
        f"({len(args.refs)} reference(s), model {args.model})"
    )
    payload = build_request(args, api_key, out_mime)
    response = post_json(payload, api_key, args.timeout)
    image = extract_image(response)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(image)
    print(f"saved {out_path} ({len(image)} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
