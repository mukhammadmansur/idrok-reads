"""Story authoring fields for the /control content manager.

`author`, `premium`, `archived` and `series` were either missing or only
present in library.json; the panel needs them in the database so an edit
reaches the site without a rebuild. The data step imports library.json once,
when the content tables are still empty, so a fresh database (local, E2E or a
new production database) starts with the shipped library.
"""

from django.db import migrations, models


def seed_library(apps, schema_editor):
    from core import content
    from core.models import Story

    if Story.objects.exists():
        return
    try:
        content.import_library()
    except Exception:  # pragma: no cover - a broken JSON must not block migrate
        pass


def unseed_library(apps, schema_editor):
    pass


class Migration(migrations.Migration):
    dependencies = [("core", "0011_request_plan_optional")]

    operations = [
        migrations.AddField(
            model_name="story",
            name="author",
            field=models.CharField(blank=True, default="", max_length=120),
        ),
        migrations.AddField(
            model_name="story",
            name="premium",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="story",
            name="archived",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="story",
            name="series",
            field=models.JSONField(blank=True, default=None, null=True),
        ),
        migrations.AlterField(
            model_name="story",
            name="status",
            field=models.CharField(
                choices=[("published", "published"), ("draft", "draft")],
                default="draft",
                max_length=16,
            ),
        ),
        migrations.RunPython(seed_library, unseed_library),
    ]
