"""Split the control panel onto its own session scope.

The panel used to ride on the family cookie, so signing out of it ended
the parent's session and any staff sign-in replaced the child profile in the
app. A `scope` column makes the two kinds of session separate rows: existing
rows are app sessions, and panel logins create "staff" rows that only the
/api/control endpoints accept.
"""

from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("core", "0014_pricing_management")]

    operations = [
        migrations.AddField(
            model_name="session",
            name="scope",
            field=models.CharField(
                choices=[("app", "app"), ("staff", "staff")],
                default="app",
                max_length=12,
            ),
        ),
    ]
