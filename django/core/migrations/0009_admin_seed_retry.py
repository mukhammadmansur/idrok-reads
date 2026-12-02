"""Re-run the admin seed: 0008 executed before DJANGO_ADMIN_PASSWORD existed.

Same logic as 0008, kept as a fresh migration so it runs again on the next
build (env vars are now present). Idempotent: skips if the user exists.
"""

import os

from django.db import migrations


def create_admin(apps, schema_editor):
    AdminUser = apps.get_model("auth", "User")
    password = os.environ.get("DJANGO_ADMIN_PASSWORD")
    if not password:
        return
    username = os.environ.get("DJANGO_ADMIN_USERNAME", "admin")
    if AdminUser.objects.filter(username=username).exists():
        return
    from django.contrib.auth.hashers import make_password

    AdminUser.objects.create(
        username=username,
        email=os.environ.get("DJANGO_ADMIN_EMAIL", ""),
        password=make_password(password),
        is_staff=True,
        is_superuser=True,
    )


class Migration(migrations.Migration):
    dependencies = [
        ("core", "0008_create_admin_user"),
        ("auth", "__latest__"),
    ]

    operations = [
        migrations.RunPython(create_admin, migrations.RunPython.noop),
    ]
