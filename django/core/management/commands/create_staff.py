"""Create a staff (control panel) account with a one-time password.

Usage (local):
    python manage.py create_staff --phone +998901234567 [--name "Admin"]
    python manage.py create_staff --email admin@example.com

The temporary password is printed ONCE to the console; the account must
change it at first sign-in in the panel. Nothing is written to files or committed.
"""

from uuid import uuid4

from django.core.management.base import BaseCommand, CommandError
from django.db import IntegrityError

from core.control import temp_password
from core.helpers import password_hash, valid_email, valid_phone
from core.models import User


class Command(BaseCommand):
    help = "Create a staff (control panel) account with a temporary password."

    def add_arguments(self, parser):
        parser.add_argument("--phone", help="Phone number (+998... or 9-digit local)")
        parser.add_argument("--email", help="Email address")
        parser.add_argument("--name", default="", help="Display name")

    def handle(self, *args, **options):
        if not options.get("phone") and not options.get("email"):
            raise CommandError("--phone yoki --email kerak.")
        phone = valid_phone(options["phone"]) if options.get("phone") else None
        email = valid_email(options["email"]) if options.get("email") else None
        secret = temp_password()
        try:
            user = User.objects.create(
                uid=str(uuid4()),
                phone=phone,
                email=email,
                name=options.get("name", "").strip()[:60],
                password_hash=password_hash(secret),
                is_staff=True,
                must_change_password=True,
            )
        except IntegrityError:
            raise CommandError("Bu telefon yoki e-mail bilan akkaunt allaqachon bor.")
        self.stdout.write("Staff akkaunt yaratildi.")
        self.stdout.write(f"  Kirish: {phone or email}")
        self.stdout.write(f"  Vaqtinchalik parol: {secret}")
        self.stdout.write("Birinchi kirishda parol almashtiriladi. Parolni hech qayerga saqlamang.")