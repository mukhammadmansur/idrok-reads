"""Grading facts derived from the same published library the browser reads.

Port of server/catalog.mjs: published stories contribute {pages, answers,
options}; the general quiz contributes its own grading facts.

The database is the source of truth so admin edits are graded immediately.
The seed `core/seed/library.json` is only a fallback for a fresh checkout whose
tables have not been seeded yet (and for the very first import, before
migrations run). It is server-only: the browser bundle no longer contains it.
"""

import json
from pathlib import Path

LIBRARY_PATH = Path(__file__).resolve().parent / "seed" / "library.json"


def grading(quiz):
    return {
        "answers": [question["answer"] for question in quiz],
        "options": [len(question["options"]) for question in quiz],
    }


def _grading_from_json():
    with open(LIBRARY_PATH, encoding="utf-8") as library_file:
        library = json.load(library_file)
    return {
        "stories": {
            story["id"]: {
                "pages": len(story["pages"]),
                "premium": str(story.get("category", "")).strip().lower() == "premium",
                "price": int(story.get("price") or 0),
                **grading(story["quiz"]),
            }
            for story in library["stories"]
            if story["status"] == "published"
        },
        "general": grading(library["generalQuiz"]),
    }


def _grading_from_db():
    from .models import Question, Story

    stories = {}
    published = (
        Story.objects.filter(status="published", archived=False)
        .prefetch_related("pages", "questions")
        .order_by("order", "story_id")
    )
    for story in published:
        quiz = [q for q in story.questions.all() if not q.is_general]
        stories[story.story_id] = {
            "pages": len(story.pages.all()),
            "premium": bool(story.premium),
            "price": int(story.price or 0),
            "answers": [q.answer for q in quiz],
            "options": [len(q.options or []) for q in quiz],
        }
    general = list(Question.objects.filter(is_general=True).order_by("order", "qid"))
    return {
        "stories": stories,
        "general": {
            "answers": [q.answer for q in general],
            "options": [len(q.options or []) for q in general],
        },
    }


def build_catalog():
    try:
        catalog_from_db = _grading_from_db()
    except Exception:  # tables missing, no DB, or an unmigrated checkout
        return _grading_from_json()
    if not catalog_from_db["stories"]:
        # An empty database must not silently unlock or break grading; the
        # bundled JSON is the only sane answer until the content is seeded.
        return _grading_from_json()
    return catalog_from_db


def get_catalog():
    """Grading facts for the current database state.

    Built on every call: it is a handful of small queries, and a cached copy
    would grade a book the staff panel has just edited (or one a test rolled
    back).
    """
    return build_catalog()


def reload_catalog():
    """Kept for callers that expect an explicit refresh after content edits."""
    return build_catalog()


def story_by_id(value):
    return get_catalog()["stories"].get(value) if isinstance(value, str) else None
