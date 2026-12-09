"""Optional Telegram admin notifications.

Configured purely through environment variables — never hardcode the bot
token or chat id. When either is missing the call is a silent no-op, so the
product works unchanged without Telegram. Failures are logged without
secrets and never break the request that triggered them.
"""

import json
import logging
import os
import urllib.request

logger = logging.getLogger(__name__)


def notify_admin(text):
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "")
    chat_id = os.environ.get("TELEGRAM_ADMIN_CHAT_ID", "")
    if not token or not chat_id:
        return False
    request = urllib.request.Request(
        f"https://api.telegram.org/bot{token}/sendMessage",
        data=json.dumps({"chat_id": chat_id, "text": text}).encode(),
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=5) as response:
            return response.status == 200
    except Exception:
        # Do not log the URL (it embeds the bot token).
        logger.warning("Telegram admin notification failed")
        return False