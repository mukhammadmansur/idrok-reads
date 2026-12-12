"""Staff-only book (Story) management for the staff panel.

The database is the source of truth for the library: the public content API
(`/api/content`) and the grading catalog both read these rows, so an edit here
reaches the live site without a rebuild. Every mutation writes an AuditLog row
and refreshes the in-memory grading catalog.
"""

import re

from django.db import IntegrityError, transaction
from django.db.models import Count, Q

from .catalog import reload_catalog
from .content import story_payload
from .helpers import ApiError, CONTROL_CHARS, iso, keys, require_value
from .models import AuditLog, Question, Story, StoryPage

SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
STORY_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{1,64}$")
QUESTION_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{1,64}$")
STATUSES = ("published", "draft")
# Covers, page images and video links are rendered by the browser, so only
# same-origin paths and plain http(s) URLs are accepted (never javascript:).
SAFE_ASSET_PREFIXES = ("/", "http://", "https://")

MAX_PRICE = 10_000_000
MAX_PAGES = 200
MAX_QUESTIONS = 50

CREATE_KEYS = (
    "id",
    "slug",
    "title",
    "subtitle",
    "description",
    "author",
    "cover",
    "age",
    "minutes",
    "category",
    "reward",
    "premium",
    "price",
    "order",
    "status",
    "archived",
    "series",
    "video",
    "pages",
    "quiz",
)
UPDATE_KEYS = tuple(key for key in CREATE_KEYS if key != "id")


# -- field validation ---------------------------------------------------------


def _text(value, label, limit, *, required=False, newlines=False):
    require_value(isinstance(value, str), f"{label} matn bo‘lsin.")
    require_value(len(value) <= limit, f"{label} {limit} belgidan oshmasin.")
    probe = value.replace("\n", "").replace("\t", "") if newlines else value
    require_value(not CONTROL_CHARS.search(probe), f"{label} taqiqlangan belgi bor.")
    if required:
        require_value(bool(value.strip()), f"{label} bo‘sh bo‘lmasin.")
    return value


def _asset(value, label, limit=500):
    _text(value, label, limit)
    if value:
        require_value(
            value.startswith(SAFE_ASSET_PREFIXES),
            f"{label} manzili noto‘g‘ri (faqat / yoki http(s) havolalar).",
        )
    return value


def _int(value, label, low, high):
    require_value(
        isinstance(value, int) and not isinstance(value, bool) and low <= value <= high,
        f"{label} {low}–{high} oralig‘ida bo‘lsin.",
    )
    return value


def _bool(value, label):
    require_value(isinstance(value, bool), f"{label} ha/yo‘q qiymatida bo‘lsin.")
    return value


def _age(value):
    require_value(
        isinstance(value, list) and len(value) == 2,
        "Yosh oralig‘i [min, max] ko‘rinishida bo‘lsin.",
    )
    low = _int(value[0], "Minimal yosh", 0, 18)
    high = _int(value[1], "Maksimal yosh", 0, 18)
    require_value(low <= high, "Minimal yosh maksimaldan katta bo‘lmasin.")
    return low, high


def _series(value):
    if value is None:
        return None
    require_value(isinstance(value, dict), "Seriya ma’lumoti noto‘g‘ri.")
    keys(value, ["id", "name", "part", "total"])
    return {
        "id": _text(value.get("id", ""), "Seriya id si", 64, required=True),
        "name": _text(value.get("name", ""), "Seriya nomi", 120, required=True),
        "part": _int(value.get("part"), "Seriya qismi", 1, 99),
        "total": _int(value.get("total"), "Seriyadagi kitoblar soni", 1, 99),
    }


def _video(value):
    require_value(isinstance(value, dict), "Video ma’lumoti noto‘g‘ri.")
    keys(value, ["url", "title", "credit", "poster"])
    return {
        "video_url": _asset(value.get("url", ""), "Video havolasi"),
        "video_title": _text(value.get("title", ""), "Video nomi", 120),
        "video_credit": _text(value.get("credit", ""), "Video manbasi", 120),
        "video_poster": _asset(value.get("poster", ""), "Video posteri"),
    }


def _pages(value):
    require_value(
        isinstance(value, list) and len(value) <= MAX_PAGES,
        f"Sahifalar ro‘yxati noto‘g‘ri (ko‘pi bilan {MAX_PAGES} ta).",
    )
    parsed = []
    for index, page in enumerate(value, start=1):
        require_value(isinstance(page, dict), f"{index}-sahifa noto‘g‘ri.")
        keys(page, ["text", "image", "alt"])
        parsed.append(
            {
                "text": _text(
                    page.get("text", ""),
                    f"{index}-sahifa matni",
                    4000,
                    required=True,
                    newlines=True,
                ),
                "image": _asset(page.get("image", ""), f"{index}-sahifa rasmi"),
                "alt": _text(page.get("alt", ""), f"{index}-sahifa tavsifi", 200),
            }
        )
    return parsed


def _quiz(value):
    require_value(
        isinstance(value, list) and len(value) <= MAX_QUESTIONS,
        f"Savollar ro‘yxati noto‘g‘ri (ko‘pi bilan {MAX_QUESTIONS} ta).",
    )
    parsed = []
    seen = set()
    for index, question in enumerate(value, start=1):
        require_value(isinstance(question, dict), f"{index}-savol noto‘g‘ri.")
        keys(question, ["id", "prompt", "options", "answer", "explanation"])
        qid = question.get("id")
        require_value(
            isinstance(qid, str) and bool(QUESTION_ID_RE.fullmatch(qid)),
            f"{index}-savol id si noto‘g‘ri.",
        )
        require_value(qid not in seen, f"{index}-savol id si takrorlangan.")
        seen.add(qid)
        options = question.get("options")
        require_value(
            isinstance(options, list) and 2 <= len(options) <= 6,
            f"{index}-savolda 2–6 ta javob bo‘lsin.",
        )
        cleaned = [
            _text(option, f"{index}-savol javobi", 300, required=True)
            for option in options
        ]
        answer = _int(
            question.get("answer"), f"{index}-savol to‘g‘ri javobi", 0, len(cleaned) - 1
        )
        parsed.append(
            {
                "qid": qid,
                "prompt": _text(
                    question.get("prompt", ""),
                    f"{index}-savol matni",
                    1000,
                    required=True,
                    newlines=True,
                ),
                "options": cleaned,
                "answer": answer,
                "explanation": _text(
                    question.get("explanation", ""),
                    f"{index}-savol izohi",
                    600,
                    newlines=True,
                ),
            }
        )
    return parsed


# -- serialization ------------------------------------------------------------


def story_brief(story, page_count=None, question_count=None):
    return {
        "id": story.story_id,
        "slug": story.slug,
        "title": story.title,
        "subtitle": story.subtitle,
        "author": story.author,
        "description": story.description,
        "cover": story.cover,
        "age": [story.age_min, story.age_max],
        "minutes": story.minutes,
        "category": story.category,
        "reward": story.reward,
        "premium": story.premium,
        "archived": story.archived,
        "price": story.price,
        "order": story.order,
        "status": story.status,
        "series": story.series,
        "pageCount": page_count if page_count is not None else story.pages.count(),
        "questionCount": (
            question_count
            if question_count is not None
            else story.questions.filter(is_general=False).count()
        ),
        "updatedAt": iso(story.updated_at),
    }


def story_detail(story):
    payload = story_payload(story)
    payload["archived"] = story.archived
    payload["order"] = story.order
    payload["price"] = story.price
    payload["premium"] = story.premium
    return payload


# -- queries ------------------------------------------------------------------


def list_stories(q="", category="", premium="", status=""):
    require_value(isinstance(q, str) and len(q) <= 100, "Qidiruv so‘rovi noto‘g‘ri.")
    require_value(isinstance(category, str) and len(category) <= 64, "Kategoriya noto‘g‘ri.")
    require_value(premium in ("", "1", "0"), "Premium filtri noto‘g‘ri.")
    require_value(status in ("", "published", "draft", "archived"), "Holat filtri noto‘g‘ri.")
    qs = Story.objects.annotate(
        page_count=Count("pages", distinct=True),
        question_count=Count(
            "questions", filter=Q(questions__is_general=False), distinct=True
        ),
    )
    q = q.strip()
    if q:
        qs = qs.filter(
            Q(title__icontains=q)
            | Q(slug__icontains=q)
            | Q(story_id__icontains=q)
            | Q(author__icontains=q)
        )
    if category:
        qs = qs.filter(category__iexact=category)
    if premium == "1":
        qs = qs.filter(premium=True)
    elif premium == "0":
        qs = qs.filter(premium=False)
    if status == "archived":
        qs = qs.filter(archived=True)
    elif status:
        qs = qs.filter(status=status, archived=False)
    rows = qs.order_by("order", "story_id")
    return {
        "stories": [
            story_brief(row, row.page_count, row.question_count) for row in rows
        ],
        "categories": sorted(
            {
                value
                for value in Story.objects.values_list("category", flat=True)
                if value
            }
        ),
    }


def get_story(story_id):
    story = Story.objects.filter(story_id=story_id).first()
    if not story:
        raise ApiError(404, "Kitob topilmadi.", "not_found")
    return story


# -- mutations ----------------------------------------------------------------


def _apply(story, body, *, creating):
    fields = {}
    if creating:
        require_value("title" in body, "Kitob nomini kiriting.")
        require_value("slug" in body, "Kitob slugini kiriting.")
    if "slug" in body:
        slug = body["slug"]
        require_value(
            isinstance(slug, str) and bool(SLUG_RE.fullmatch(slug)),
            "Slug faqat kichik harf, raqam va chiziqchadan iborat bo‘lsin.",
        )
        fields["slug"] = slug
    if "title" in body:
        fields["title"] = _text(body["title"], "Kitob nomi", 120, required=True)
    if "subtitle" in body:
        fields["subtitle"] = _text(body["subtitle"], "Qisqa nom", 200)
    if "description" in body:
        fields["description"] = _text(
            body["description"], "Tavsif", 4000, newlines=True
        )
    if "author" in body:
        fields["author"] = _text(body["author"], "Muallif", 120)
    if "cover" in body:
        fields["cover"] = _asset(body["cover"], "Muqova")
    if "age" in body:
        fields["age_min"], fields["age_max"] = _age(body["age"])
    if "minutes" in body:
        fields["minutes"] = _int(body["minutes"], "O‘qish vaqti", 1, 120)
    if "category" in body:
        fields["category"] = _text(body["category"], "Kategoriya", 64)
    if "reward" in body:
        fields["reward"] = _text(body["reward"], "Mukofot", 120)
    if "premium" in body:
        fields["premium"] = _bool(body["premium"], "Premium")
    if "price" in body:
        fields["price"] = _int(body["price"], "Narx", 0, MAX_PRICE)
    if "order" in body:
        fields["order"] = _int(body["order"], "Tartib", 0, 100000)
    if "status" in body:
        require_value(
            body["status"] in STATUSES, "Nashr holati qoralama yoki nashr bo‘lsin."
        )
        fields["status"] = body["status"]
    if "archived" in body:
        fields["archived"] = _bool(body["archived"], "Arxiv")
    if "series" in body:
        fields["series"] = _series(body["series"])
    if "video" in body:
        fields.update(_video(body["video"]))

    pages = _pages(body["pages"]) if "pages" in body else None
    quiz = _quiz(body["quiz"]) if "quiz" in body else None
    for name, value in fields.items():
        setattr(story, name, value)
    return fields, pages, quiz


def _write_children(story, pages, quiz):
    if pages is not None:
        story.pages.all().delete()
        StoryPage.objects.bulk_create(
            [
                StoryPage(story=story, order=index, **page)
                for index, page in enumerate(pages)
            ]
        )
    if quiz is not None:
        story.questions.filter(is_general=False).delete()
        Question.objects.bulk_create(
            [
                Question(story=story, is_general=False, order=index, **question)
                for index, question in enumerate(quiz)
            ]
        )


def create_story(body, actor):
    keys(body, CREATE_KEYS)
    story = Story(story_id="", status="draft")
    fields, pages, quiz = _apply(story, body, creating=True)
    story_id = body.get("id") or story.slug
    require_value(
        isinstance(story_id, str) and bool(STORY_ID_RE.fullmatch(story_id)),
        "Kitob id si noto‘g‘ri.",
    )
    story.story_id = story_id
    if Story.objects.filter(Q(story_id=story_id) | Q(slug=story.slug)).exists():
        raise ApiError(409, "Bu id yoki slug bilan kitob allaqachon bor.", "already_exists")
    try:
        with transaction.atomic():
            story.save()
            _write_children(story, pages, quiz)
            AuditLog.objects.create(
                actor=actor,
                action="story.create",
                detail={"story": story.story_id, "title": story.title},
            )
    except IntegrityError:
        raise ApiError(409, "Bu id yoki slug bilan kitob allaqachon bor.", "already_exists")
    reload_catalog()
    return story_detail(story)


def update_story(story_id, body, actor):
    keys(body, UPDATE_KEYS)
    require_value(bool(body), "O‘zgartirish uchun maydon yuboring.")
    story = get_story(story_id)
    before = {
        "status": story.status,
        "archived": story.archived,
        "premium": story.premium,
        "price": story.price,
    }
    fields, pages, quiz = _apply(story, body, creating=False)
    clash = Story.objects.filter(Q(story_id=story.story_id) | Q(slug=story.slug)).exclude(
        pk=story.pk
    )
    if clash.exists():
        raise ApiError(409, "Bu id yoki slug bilan kitob allaqachon bor.", "already_exists")
    try:
        with transaction.atomic():
            story.save()
            _write_children(story, pages, quiz)
            action = "story.update"
            if "archived" in fields and fields["archived"] != before["archived"]:
                action = "story.archive" if fields["archived"] else "story.restore"
            AuditLog.objects.create(
                actor=actor,
                action=action,
                detail={
                    "story": story.story_id,
                    "changed": sorted(fields),
                    "pages": pages is not None,
                    "quiz": quiz is not None,
                },
            )
    except IntegrityError:
        raise ApiError(409, "Bu id yoki slug bilan kitob allaqachon bor.", "already_exists")
    reload_catalog()
    return story_detail(story)


def delete_story(story_id, actor):
    story = get_story(story_id)
    with transaction.atomic():
        detail = {"story": story.story_id, "title": story.title, "status": story.status}
        story.delete()
        AuditLog.objects.create(actor=actor, action="story.delete", detail=detail)
    reload_catalog()
    return {"deleted": story_id}
