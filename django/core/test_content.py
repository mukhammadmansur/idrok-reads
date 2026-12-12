"""Content pipeline tests: public content API + staff book management.

The library lives in the database, so these tests prove the whole promise of
the content manager: an edit made in the staff panel reaches the public API and the
grading catalog without a rebuild, drafts and archived books never leak, and
only staff can write.
"""

from django.test import Client

from core.catalog import story_by_id
from core.models import AuditLog, Story
from core.test_control import ControlBase

NEW_STORY = {
    "slug": "yangi-kitob",
    "title": "Yangi kitob",
    "subtitle": "Qisqa nom",
    "author": "Aziza Karimova",
    "category": "Ertak",
    "age": [5, 9],
    "minutes": 4,
    "description": "Kichik bir tavsif.",
    "cover": "/art/worlds/cover-oy-dosti-v2.webp",
    "reward": "Yangi do‘st",
    "premium": False,
    "price": 0,
    "order": 99,
    "status": "published",
    "pages": [
        {"text": "Birinchi sahifa matni.", "image": "/art/picture-moon-opening.webp", "alt": "Oy"},
        {"text": "Ikkinchi sahifa matni.", "image": "", "alt": ""},
    ],
    "quiz": [
        {
            "id": "yangi-1",
            "prompt": "Birinchi savol?",
            "options": ["A", "B", "C"],
            "answer": 1,
            "explanation": "Izoh.",
        }
    ],
}


class ContentApiTests(ControlBase):
    def test_public_library_comes_from_the_database(self):
        response, data = self.request(Client(), "/api/content")
        self.assertEqual(response.status_code, 200)
        published = Story.objects.filter(status="published", archived=False)
        self.assertEqual(len(data["stories"]), published.count())
        self.assertTrue(data["generalQuiz"])
        first = data["stories"][0]
        for key in ("id", "slug", "title", "author", "cover", "age", "category",
                    "premium", "status", "pages", "quiz"):
            self.assertIn(key, first)
        self.assertTrue(all(page["text"] for page in first["pages"]))
        self.assertTrue(all(2 <= len(q["options"]) <= 6 for q in first["quiz"]))

    def test_story_detail_by_slug(self):
        story = Story.objects.filter(status="published", archived=False).first()
        response, data = self.request(Client(), f"/api/content/stories/{story.slug}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(data["id"], story.story_id)
        self.assertEqual(len(data["pages"]), story.pages.count())
        response, data = self.request(Client(), "/api/content/stories/yoq-kitob")
        self.assertEqual(response.status_code, 404)
        self.assertEqual(data["code"], "not_found")

    def test_draft_and_archived_books_never_reach_the_public_api(self):
        staff = self.staff_client()
        story = Story.objects.filter(status="published").first()
        self.request(staff, f"/api/control/stories/{story.story_id}", "PATCH", {"status": "draft"})
        response, data = self.request(Client(), "/api/content")
        self.assertNotIn(story.story_id, [item["id"] for item in data["stories"]])
        response, _ = self.request(Client(), f"/api/content/stories/{story.slug}")
        self.assertEqual(response.status_code, 404)

        self.request(
            staff, f"/api/control/stories/{story.story_id}", "PATCH",
            {"status": "published", "archived": True},
        )
        response, data = self.request(Client(), "/api/content")
        self.assertNotIn(story.story_id, [item["id"] for item in data["stories"]])
        self.assertIsNone(story_by_id(story.story_id))

    def test_staff_edit_reaches_the_public_api_without_a_rebuild(self):
        staff = self.staff_client()
        story = Story.objects.filter(status="published").first()
        response, data = self.request(
            staff, f"/api/control/stories/{story.story_id}", "PATCH",
            {"title": "Tahrirlangan nom", "author": "Yangi muallif", "price": 12000},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(data["title"], "Tahrirlangan nom")
        response, library = self.request(Client(), "/api/content")
        edited = next(item for item in library["stories"] if item["id"] == story.story_id)
        self.assertEqual(edited["title"], "Tahrirlangan nom")
        self.assertEqual(edited["author"], "Yangi muallif")
        self.assertEqual(edited["price"], 12000)
        self.assertEqual(story_by_id(story.story_id)["price"], 12000)
        self.assertTrue(AuditLog.objects.filter(action="story.update").exists())


class ControlStoryAccessTests(ControlBase):
    def test_only_staff_can_read_or_write_books(self):
        paths = ("/api/control/stories", "/api/control/stories/oy-dosti")
        for path in paths:
            response, _ = self.request(Client(), path)
            self.assertEqual(response.status_code, 401, path)
        # A family cookie is not a panel credential, so the whole staff surface
        # answers 401 for a parent rather than 403.
        parent, _ = self.parent_client()
        for path in paths:
            response, data = self.request(parent, path)
            self.assertEqual(response.status_code, 401, path)
            self.assertEqual(data["code"], "unauthorized")
        response, _ = self.request(parent, "/api/control/stories", "POST", NEW_STORY)
        self.assertEqual(response.status_code, 401)
        response, _ = self.request(
            parent, "/api/control/stories/oy-dosti", "PATCH", {"title": "X"}
        )
        self.assertEqual(response.status_code, 401)
        response, _ = self.request(parent, "/api/control/stories/oy-dosti", "DELETE")
        self.assertEqual(response.status_code, 401)
        self.assertEqual(Story.objects.filter(story_id="yangi-kitob").count(), 0)

    def test_list_filters(self):
        staff = self.staff_client()
        self.request(staff, "/api/control/stories", "POST", NEW_STORY)
        response, data = self.request(staff, "/api/control/stories")
        self.assertEqual(response.status_code, 200)
        self.assertIn("Ertak", data["categories"])
        self.assertTrue(any(row["id"] == "yangi-kitob" for row in data["stories"]))
        row = next(row for row in data["stories"] if row["id"] == "yangi-kitob")
        self.assertEqual(row["pageCount"], 2)
        self.assertEqual(row["questionCount"], 1)

        response, data = self.request(staff, "/api/control/stories?q=yangi")
        self.assertEqual([row["id"] for row in data["stories"]], ["yangi-kitob"])
        response, data = self.request(staff, "/api/control/stories?category=Ilmiy")
        self.assertTrue(data["stories"])
        self.assertTrue(all(row["category"] == "Ilmiy" for row in data["stories"]))
        response, data = self.request(staff, "/api/control/stories?premium=1")
        self.assertTrue(data["stories"])
        self.assertTrue(all(row["premium"] for row in data["stories"]))
        response, data = self.request(staff, "/api/control/stories?premium=0")
        self.assertTrue(all(not row["premium"] for row in data["stories"]))
        response, data = self.request(staff, "/api/control/stories?status=draft")
        self.assertEqual(data["stories"], [])
        response, _ = self.request(staff, "/api/control/stories?status=yoq")
        self.assertEqual(response.status_code, 400)


class ControlStoryWriteTests(ControlBase):
    def test_create_publishes_immediately_and_is_graded(self):
        staff = self.staff_client()
        response, data = self.request(staff, "/api/control/stories", "POST", NEW_STORY)
        self.assertEqual(response.status_code, 201)
        self.assertEqual(data["id"], "yangi-kitob")
        self.assertEqual(len(data["pages"]), 2)
        self.assertEqual(data["quiz"][0]["answer"], 1)
        self.assertTrue(AuditLog.objects.filter(action="story.create").exists())

        # The new book is live for everyone and graded by the server.
        response, library = self.request(Client(), "/api/content")
        self.assertIn("yangi-kitob", [item["id"] for item in library["stories"]])
        graded = story_by_id("yangi-kitob")
        self.assertEqual(graded["pages"], 2)
        self.assertEqual(graded["answers"], [1])
        self.assertEqual(graded["options"], [3])

        parent, _ = self.parent_client()
        child_id = self.child(parent)
        response, _ = self.request(
            parent, f"/api/children/{child_id}/events", "POST",
            {"events": [{"id": self.event_id(), "type": "reading",
                         "storyId": "yangi-kitob", "page": 1, "complete": True}]},
        )
        self.assertEqual(response.status_code, 200)

    def test_duplicate_slug_and_unknown_field_are_rejected(self):
        staff = self.staff_client()
        response, data = self.request(staff, "/api/control/stories", "POST", NEW_STORY)
        self.assertEqual(response.status_code, 201)
        response, data = self.request(staff, "/api/control/stories", "POST", NEW_STORY)
        self.assertEqual(response.status_code, 409)
        self.assertEqual(data["code"], "already_exists")
        response, _ = self.request(
            staff, "/api/control/stories", "POST", {**NEW_STORY, "slug": "boshqa", "noma": 1}
        )
        self.assertEqual(response.status_code, 400)

    def test_field_validation(self):
        staff = self.staff_client()
        bad_payloads = [
            {**NEW_STORY, "slug": "Yangi Kitob"},
            {**NEW_STORY, "slug": "boshqa-1", "title": ""},
            {**NEW_STORY, "slug": "boshqa-2", "cover": "javascript:alert(1)"},
            {**NEW_STORY, "slug": "boshqa-3", "age": [9, 5]},
            {**NEW_STORY, "slug": "boshqa-4", "age": [5]},
            {**NEW_STORY, "slug": "boshqa-5", "price": -1},
            {**NEW_STORY, "slug": "boshqa-6", "price": "12000"},
            {**NEW_STORY, "slug": "boshqa-7", "minutes": 0},
            {**NEW_STORY, "slug": "boshqa-8", "status": "nashr"},
            {**NEW_STORY, "slug": "boshqa-9", "premium": "ha"},
            {**NEW_STORY, "slug": "boshqa-10", "title": "Nom\u0000"},
            {**NEW_STORY, "slug": "boshqa-11", "pages": [{"text": ""}]},
            {**NEW_STORY, "slug": "boshqa-12", "pages": [{"text": "ok", "image": "javascript:x"}]},
            {**NEW_STORY, "slug": "boshqa-13", "quiz": [
                {"id": "q1", "prompt": "?", "options": ["A"], "answer": 0}]},
            {**NEW_STORY, "slug": "boshqa-14", "quiz": [
                {"id": "q1", "prompt": "?", "options": ["A", "B"], "answer": 5}]},
            {**NEW_STORY, "slug": "boshqa-15", "series": {"nomi": "x"}},
            {**NEW_STORY, "slug": "boshqa-16", "video": {"url": "javascript:x"}},
        ]
        for payload in bad_payloads:
            response, _ = self.request(staff, "/api/control/stories", "POST", payload)
            self.assertEqual(response.status_code, 400, payload["slug"])
        self.assertEqual(Story.objects.filter(story_id__startswith="boshqa").count(), 0)

    def test_draft_is_saved_but_not_published(self):
        staff = self.staff_client()
        payload = {**NEW_STORY, "status": "draft"}
        response, _ = self.request(staff, "/api/control/stories", "POST", payload)
        self.assertEqual(response.status_code, 201)
        response, library = self.request(Client(), "/api/content")
        self.assertNotIn("yangi-kitob", [item["id"] for item in library["stories"]])
        self.assertIsNone(story_by_id("yangi-kitob"))
        # Staff still sees it, with the draft status.
        response, data = self.request(staff, "/api/control/stories?status=draft")
        self.assertEqual([row["id"] for row in data["stories"]], ["yangi-kitob"])

    def test_pages_and_quiz_can_be_replaced(self):
        staff = self.staff_client()
        self.request(staff, "/api/control/stories", "POST", NEW_STORY)
        response, data = self.request(
            staff, "/api/control/stories/yangi-kitob", "PATCH",
            {
                "pages": [
                    {"text": "Yangi 1", "image": "", "alt": ""},
                    {"text": "Yangi 2", "image": "", "alt": ""},
                    {"text": "Yangi 3", "image": "", "alt": ""},
                ],
                "quiz": [
                    {"id": "yangi-1", "prompt": "Yangi savol?", "options": ["A", "B"], "answer": 0},
                    {"id": "yangi-2", "prompt": "Yana?", "options": ["A", "B", "C", "D"], "answer": 3},
                ],
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual([page["text"] for page in data["pages"]], ["Yangi 1", "Yangi 2", "Yangi 3"])
        graded = story_by_id("yangi-kitob")
        self.assertEqual(graded["pages"], 3)
        self.assertEqual(graded["answers"], [0, 3])
        self.assertEqual(graded["options"], [2, 4])

        # A page index beyond the new length is rejected by the grader.
        parent, _ = self.parent_client()
        child_id = self.child(parent)
        response, _ = self.request(
            parent, f"/api/children/{child_id}/events", "POST",
            {"events": [{"id": self.event_id(), "type": "reading",
                         "storyId": "yangi-kitob", "page": 5, "complete": False}]},
        )
        self.assertEqual(response.status_code, 400)

    def test_premium_and_price_gate_reading_until_staff_changes_them(self):
        staff = self.staff_client()
        self.request(
            staff, "/api/control/stories", "POST",
            {**NEW_STORY, "premium": True, "price": 19000},
        )
        parent, _ = self.parent_client()
        child_id = self.child(parent)
        event = {"id": self.event_id(), "type": "reading", "storyId": "yangi-kitob",
                 "page": 0, "complete": False}
        response, data = self.request(
            parent, f"/api/children/{child_id}/events", "POST", {"events": [event]}
        )
        self.assertEqual(response.status_code, 402)
        self.assertEqual(data["code"], "premium_required")

        # Making it free in the panel unlocks it without any deploy.
        self.request(
            staff, "/api/control/stories/yangi-kitob", "PATCH",
            {"premium": False, "price": 0},
        )
        response, _ = self.request(
            parent, f"/api/children/{child_id}/events", "POST",
            {"events": [{**event, "id": self.event_id()}]},
        )
        self.assertEqual(response.status_code, 200)

    def test_archive_restore_and_delete(self):
        staff = self.staff_client()
        self.request(staff, "/api/control/stories", "POST", NEW_STORY)
        response, data = self.request(
            staff, "/api/control/stories/yangi-kitob", "PATCH", {"archived": True}
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(data["archived"])
        self.assertTrue(AuditLog.objects.filter(action="story.archive").exists())
        response, data = self.request(staff, "/api/control/stories?status=archived")
        self.assertEqual([row["id"] for row in data["stories"]], ["yangi-kitob"])
        response, library = self.request(Client(), "/api/content")
        self.assertNotIn("yangi-kitob", [item["id"] for item in library["stories"]])

        response, _ = self.request(
            staff, "/api/control/stories/yangi-kitob", "PATCH", {"archived": False}
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(AuditLog.objects.filter(action="story.restore").exists())
        response, library = self.request(Client(), "/api/content")
        self.assertIn("yangi-kitob", [item["id"] for item in library["stories"]])

        response, data = self.request(staff, "/api/control/stories/yangi-kitob", "DELETE")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(data["deleted"], "yangi-kitob")
        self.assertFalse(Story.objects.filter(story_id="yangi-kitob").exists())
        self.assertTrue(AuditLog.objects.filter(action="story.delete").exists())
        response, _ = self.request(staff, "/api/control/stories/yangi-kitob", "DELETE")
        self.assertEqual(response.status_code, 404)

    def test_story_detail_for_the_editor(self):
        staff = self.staff_client()
        self.request(staff, "/api/control/stories", "POST", NEW_STORY)
        response, data = self.request(staff, "/api/control/stories/yangi-kitob")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(data["author"], "Aziza Karimova")
        self.assertEqual(data["age"], [5, 9])
        self.assertEqual(data["order"], 99)
        self.assertEqual(len(data["pages"]), 2)
        response, _ = self.request(staff, "/api/control/stories/yoq-kitob")
        self.assertEqual(response.status_code, 404)

    def test_series_round_trip(self):
        staff = self.staff_client()
        series = {"id": "yangi-seriya", "name": "Yangi seriya", "part": 1, "total": 2}
        response, data = self.request(
            staff, "/api/control/stories", "POST", {**NEW_STORY, "series": series}
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(data["series"], series)
        response, library = self.request(Client(), "/api/content")
        entry = next(item for item in library["stories"] if item["id"] == "yangi-kitob")
        self.assertEqual(entry["series"], series)
        response, _ = self.request(
            staff, "/api/control/stories/yangi-kitob", "PATCH",
            {"series": {"id": "x", "name": "X"}},
        )
        self.assertEqual(response.status_code, 400)

    def test_empty_update_is_rejected(self):
        staff = self.staff_client()
        response, _ = self.request(staff, "/api/control/stories/oy-dosti", "PATCH", {})
        self.assertEqual(response.status_code, 400)
