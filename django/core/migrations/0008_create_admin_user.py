"""Creates the /admin superuser on Render when env vars are present.

The /admin site authenticates against django.contrib.auth's own User table
(the app's core.User accounts are a separate cookie-auth system), so this
seeds auth.User. Nothing is committed as a secret: the password comes from
the DJANGO_ADMIN_PASSWORD environment variable. Without it the migration is
a no-op, so local SQLite runs and the public repo stay clean.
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


def drop_admin(apps, schema_editor):
    AdminUser = apps.get_model("auth", "User")
    username = os.environ.get("DJANGO_ADMIN_USERNAME", "admin")
    AdminUser.objects.filter(username=username, is_superuser=True).delete()


class Migration(migrations.Migration):
    dependencies = [
        ("core", "0007_passwordresettoken"),
        ("auth", "0012_alter_user_first_name_max_length"),
    ]

    operations = [
        migrations.RunPython(create_admin, drop_admin),
    ]
