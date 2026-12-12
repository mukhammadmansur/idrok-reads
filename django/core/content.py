"""Bridge between the server-only seed and the Django content tables.

`import_library` seeds the database from `core/seed/library.json`;
`export_library` writes the current database back to that same file so the
server grading catalog and a fresh checkout stay in sync with admin edits. The
seed is never bundled for the browser: the public API is the only source of
story text.

Both are idempotent and safe to run repeatedly. `story_payload` is the single
serializer used by the public content API and by the export, so what the
browser reads and what the backup file contains can never drift.
"""

import json
from pathlib import Path

from .catalog import LIBRARY_PATH, reload_catalog
from .helpers import ApiError
from .models import Question, Story, StoryPage


def _read_json():
    with open(LIBRARY_PATH, encoding="utf-8") as handle:
        return json.load(handle)


def _is_premium(item):
    if "premium" in item:
        return bool(item["premium"])
    return str(item.get("category", "")).strip().lower() == "premium"


def import_library() -> dict:
    """Load library.json into Story / StoryPage / Question tables. Returns counts."""
    data = _read_json()
    stories = 0
    pages = 0
    questions = 0

    for order, item in enumerate(data.get("stories", []), start=1):
        video = item.get("video") or {}
        story, _ = Story.objects.update_or_create(
            story_id=item["id"],
            defaults={
                "slug": item["slug"],
                "title": item["title"],
                "subtitle": item.get("subtitle", ""),
                "description": item.get("description", ""),
                "author": item.get("author", ""),
                "cover": item.get("cover", ""),
                "age_min": item["age"][0],
                "age_max": item["age"][1],
                "minutes": item.get("minutes", 5),
                "category": item.get("category", ""),
                "reward": item.get("reward", ""),
                "premium": _is_premium(item),
                "archived": bool(item.get("archived", False)),
                "series": item.get("series") or None,
                "status": item.get("status", "published"),
                "order": item.get("order", order),
                "price": item.get("price", 0),
                "video_url": video.get("url", ""),
                "video_title": video.get("title", ""),
                "video_credit": video.get("credit", ""),
                "video_poster": video.get("poster", ""),
                "video_source": video.get("source", "library"),
            },
        )
        stories += 1

        story.pages.all().delete()
        for p_index, page in enumerate(item.get("pages", [])):
            StoryPage.objects.create(
                story=story,
                order=p_index,
                text=page.get("text", ""),
                image=page.get("image", ""),
                alt=page.get("alt", ""),
            )
            pages += 1

        story.questions.all().delete()
        for q_index, q in enumerate(item.get("quiz", [])):
            Question.objects.create(
                story=story,
                is_general=False,
                qid=q["id"],
                order=q_index,
                prompt=q["prompt"],
                options=q["options"],
                answer=q["answer"],
                explanation=q.get("explanation", ""),
            )
            questions += 1

    Question.objects.filter(is_general=True).delete()
    for g_index, q in enumerate(data.get("generalQuiz", [])):
        Question.objects.create(
            story=None,
            is_general=True,
            qid=q["id"],
            order=g_index,
            prompt=q["prompt"],
            options=q["options"],
            answer=q["answer"],
            explanation=q.get("explanation", ""),
        )
        questions += 1

    reload_catalog()
    return {"stories": stories, "pages": pages, "questions": questions}


def story_locked(story: Story, access: dict | None) -> bool:
    """Whether this visitor may read the whole book.

    `access` is `store.access_level()` for the current session, or an empty
    dict for anonymous readers. A premium plan opens premium books, VIP opens
    everything, and a one-off purchase opens that single story.
    """
    if not story.premium and not story.price:
        return False
    access = access or {}
    if access.get("vip"):
        return False
    if story.story_id in access.get("stories", ()):
        return False
    if story.premium:
        return not access.get("premium")
    return True


def story_payload(story: Story, access: dict | None = None) -> dict:
    """A story in the exact shape the frontend consumes (library.json entry).

    Without `access` the payload is the full book; that is what the export
    writes and what the staff editor receives. The public API always passes
    the reader's access level, so a locked book leaves the server as a honest
    preview: cover, blurb, the first page and the questions without their
    answers. Locked quiz answers must never reach a browser that cannot open
    the quiz anyway (the client gates it behind finishing the story).
    """
    locked = access is not None and story_locked(story, access)
    entry = {
        "id": story.story_id,
        "slug": story.slug,
        "title": story.title,
        "subtitle": story.subtitle,
        "description": story.description,
        "author": story.author,
        "cover": story.cover,
        "age": [story.age_min, story.age_max],
        "minutes": story.minutes,
        "category": story.category,
        "reward": story.reward,
        "premium": story.premium,
    }
    if story.video_url:
        entry["video"] = {
            "url": story.video_url,
            "title": story.video_title,
            "credit": story.video_credit,
            "poster": story.video_poster,
            "source": story.video_source or "library",
        }
    questions = story.questions.filter(is_general=False).order_by("order", "qid")
    if locked:
        entry["locked"] = True
        entry["quiz"] = [
            {"id": q.qid, "prompt": q.prompt, "options": q.options}
            for q in questions
        ]
    else:
        entry["quiz"] = [
            {
                "id": q.qid,
                "prompt": q.prompt,
                "options": q.options,
                "answer": q.answer,
                "explanation": q.explanation,
            }
            for q in questions
        ]
    entry["status"] = story.status
    pages = story.pages.order_by("order")
    if locked:
        first = pages.first()
        entry["pages"] = (
            [{"text": first.text, "image": first.image, "alt": first.alt}]
            if first
            else []
        )
        entry["pageCount"] = pages.count()
    else:
        entry["pages"] = [
            {"text": p.text, "image": p.image, "alt": p.alt} for p in pages
        ]
    if story.price:
        entry["price"] = story.price
    if story.series:
        entry["series"] = story.series
    return entry


def general_quiz_payload() -> list:
    return [
        {
            "id": q.qid,
            "prompt": q.prompt,
            "options": q.options,
            "answer": q.answer,
            "explanation": q.explanation,
        }
        for q in Question.objects.filter(is_general=True).order_by("order", "qid")
    ]


def published_stories():
    """Stories the site may show: published and not archived."""
    return (
        Story.objects.filter(status="published", archived=False)
        .prefetch_related("pages", "questions")
        .order_by("order", "story_id")
    )


def public_library(access: dict | None = None) -> dict:
    """Everything the browser needs to render the shelf, reader and quizzes.

    `access` is the reader's entitlement map (`{}` for anonymous). Locked
    books are shortened to their preview in `story_payload`.
    """
    return {
        "stories": [story_payload(story, access) for story in published_stories()],
        "generalQuiz": general_quiz_payload(),
    }


def public_story(slug: str, access: dict | None = None) -> dict:
    story = published_stories().filter(slug=slug).first()
    if not story:
        raise ApiError(404, "Kitob topilmadi.", "not_found")
    return story_payload(story, access)


def _story_to_json(story: Story, preserved_series: dict | None = None) -> dict:
    entry = story_payload(story)
    if story.archived:
        entry["archived"] = True
    if preserved_series and story.story_id in preserved_series:
        entry["series"] = preserved_series[story.story_id]
    return entry


def export_library() -> Path:
    """Write the database back to library.json. Refuses to empty an existing file."""
    existing = _read_json() if LIBRARY_PATH.exists() else {}
    stories = list(Story.objects.all().prefetch_related("pages", "questions"))
    if not stories and existing.get("stories"):
        raise RuntimeError(
            "Refusing to export: the Story table is empty but library.json "
            "has stories. Run `manage.py import_library` first."
        )
    preserved_series = {
        item["id"]: item["series"]
        for item in existing.get("stories", [])
        if isinstance(item, dict) and item.get("id") and item.get("series")
    }
    payload = {
        "stories": [_story_to_json(story, preserved_series) for story in stories],
        "generalQuiz": general_quiz_payload(),
    }
    LIBRARY_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(LIBRARY_PATH, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    reload_catalog()
    return LIBRARY_PATH
