"""Time-boxed staff entitlements ("Ruxsatlar") on the Purchase table.

Purchases were already the access mechanism for one-off items; a staff grant
is the same row with an owner (`granted_by`), an optional deadline
(`expires_at`, NULL = permanent) and a note.
"""

import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("core", "0012_story_authoring_fields")]

    operations = [
        migrations.AddField(
            model_name="purchase",
            name="expires_at",
            field=models.BigIntegerField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="purchase",
            name="granted_by",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="granted_purchases",
                to="core.user",
            ),
        ),
        migrations.AddField(
            model_name="purchase",
            name="note",
            field=models.CharField(blank=True, default="", max_length=200),
        ),
    ]
