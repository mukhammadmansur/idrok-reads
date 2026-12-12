#!/usr/bin/env node
/**
 * Fail the build if any story text reaches the browser bundle.
 *
 * Story text must only come from `/api/content` (the seed lives in the Django
 * app, deliberately outside the Vite graph). Bundling it again — even as a
 * "harmless" fallback — would put paid pages on every visitor's device, so this
 * check is a release gate: `npm run build && npm run check:bundle`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = join(root, "dist");
const seedPath = join(root, "django/core/seed/library.json");

if (!existsSync(dist)) {
  console.error("check:bundle — dist/ is missing; run `npm run build` first.");
  process.exit(2);
}

const seed = JSON.parse(readFileSync(seedPath, "utf8"));
const fragments = new Map();

const add = (text, label) => {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  if (clean.length < 32) return;
  fragments.set(clean.slice(0, 64), label);
};

for (const story of seed.stories ?? []) {
  (story.pages ?? []).forEach((page, index) =>
    add(page.text, `${story.slug} — page ${index + 1}`),
  );
  (story.quiz ?? []).forEach((question, index) => {
    add(question.prompt, `${story.slug} — quiz ${index + 1}`);
    add(question.explanation, `${story.slug} — quiz ${index + 1} explanation`);
  });
}
for (const [index, question] of (seed.generalQuiz ?? []).entries()) {
  add(question.prompt, `general quiz ${index + 1}`);
  add(question.explanation, `general quiz ${index + 1} explanation`);
}

function walk(directory) {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const files = walk(dist).filter(
  (path) => path.endsWith(".js") || path.endsWith(".html"),
);

const normalise = (value) =>
  value
    .replace(/\\[nrt]/g, " ")
    .replace(/\s+/g, "")
    .toLowerCase();

const haystacks = files.map((path) => ({
  path: path.slice(root.length),
  body: normalise(readFileSync(path, "utf8")),
}));

const hits = [];
for (const [fragment, label] of fragments) {
  const needle = normalise(fragment).slice(0, 48);
  if (!needle) continue;
  for (const file of haystacks) {
    if (file.body.includes(needle)) hits.push({ label, file: file.path });
  }
}

if (hits.length) {
  console.error(
    `check:bundle — ${hits.length} story fragment(s) found in the browser bundle:`,
  );
  for (const hit of hits.slice(0, 20)) {
    console.error(`  ${hit.label} → ${hit.file}`);
  }
  console.error(
    "Story text must come from /api/content; keep the seed under django/.",
  );
  process.exit(1);
}

console.log(
  `check:bundle — clean: ${fragments.size} story fragments absent from ${files.length} built files.`,
);
