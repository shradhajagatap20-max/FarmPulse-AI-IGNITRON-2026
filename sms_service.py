"""
Server-side Mobile Alert Delivery Service.

Supports 5 real notification channels configured via server environment variables or `.env`:
1. ntfy (Free Android/iOS push app — zero signup / zero API key): NTFY_TOPIC, NTFY_SERVER
2. Telegram Bot (Free unlimited mobile alerts): TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID
3. Email / Gmail SMTP (Free mobile email alerts): SMTP_EMAIL, SMTP_APP_PASSWORD, ALERT_TO_EMAIL
4. Twilio SMS: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER
5. Fast2SMS (India SMS): FAST2SMS_API_KEY

Security & Honesty Rules:
- Credentials stay strictly on the server (`.env` / `os.environ`) and are never exposed in GET APIs.
- Never pretends an alert was sent when no channel is configured; logs `not_configured` honestly.
"""

from __future__ import annotations

import base64
from datetime import datetime, timezone
from email.message import EmailMessage
import json
import os
from pathlib import Path
import re
import smtplib
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

BASE_DIR = Path(__file__).resolve().parent
ENV_FILE = BASE_DIR / ".env"

PROVIDER_ENV_KEYS = {
    "twilio": ("TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM_NUMBER"),
    "fast2sms": ("FAST2SMS_API_KEY",),
    "ntfy": ("NTFY_TOPIC", "NTFY_SERVER"),
    "telegram": ("TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"),
    "email": ("SMTP_EMAIL", "SMTP_APP_PASSWORD", "ALERT_TO_EMAIL", "SMTP_HOST", "SMTP_PORT"),
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _load_env_file() -> None:
    if not ENV_FILE.exists():
        return
    try:
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            stripped = line.strip()
            if not stripped or stripped.startswith("#") or "=" not in stripped:
                continue
            key, val = stripped.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and val and not os.environ.get(key):
                os.environ[key] = val
    except OSError:
        pass


def _persist_env_updates(updates: dict[str, str], clear_keys: tuple[str, ...] = ()) -> None:
    managed = set(updates.keys()) | set(clear_keys)
    existing_lines: list[str] = []
    if ENV_FILE.exists():
        try:
            for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
                stripped = line.strip()
                key_name = stripped.split("=", 1)[0].strip() if "=" in stripped and not stripped.startswith("#") else ""
                if key_name not in managed:
                    existing_lines.append(line)
        except OSError:
            existing_lines = []

    for k in clear_keys:
        os.environ.pop(k, None)
    for k, v in updates.items():
        os.environ[k] = v
        existing_lines.append(f"{k}={v}")

    ENV_FILE.write_text("\n".join(existing_lines).rstrip() + "\n", encoding="utf-8")


def normalize_phone_number(raw: str) -> str:
    """
    Validate and normalize a farmer's mobile number to E.164 format.
    - 10-digit Indian mobile numbers starting with 6-9 are normalized to +91XXXXXXXXXX.
    - Explicit E.164 numbers (+<7..15 digits>) are preserved.
    """
    cleaned = re.sub(r"[\s\-()]+", "", str(raw or "").strip())
    if not cleaned:
        raise ValueError("Mobile phone number is required.")

    if re.fullmatch(r"[6-9]\d{9}", cleaned):
        return f"+91{cleaned}"
    if re.fullmatch(r"91[6-9]\d{9}", cleaned):
        return f"+{cleaned}"
    if re.fullmatch(r"\+[1-9]\d{6,14}", cleaned):
        return cleaned

    raise ValueError("Enter a valid 10-digit mobile number (e.g. 9876543210) or E.164 format (+919876543210).")


def mask_phone(phone: str | None) -> str:
    if not phone:
        return "--"
    if len(phone) <= 6:
        return phone
    return f"{phone[:4]}****{phone[-4:]}"


def _mask_value(val: str, keep_start: int = 3, keep_end: int = 3) -> str:
    if len(val) <= keep_start + keep_end:
        return val
    return f"{val[:keep_start]}***{val[-keep_end:]}"


def _mask_email(addr: str) -> str:
    if "@" not in addr:
        return _mask_value(addr, 2, 2)
    local, domain = addr.split("@", 1)
    return f"{local[:2]}***@{domain}"


def save_sms_gateway_config(provider: str, **creds) -> dict[str, Any]:
    provider = str(provider or "").strip().lower()
    updates: dict[str, str] = {}
    clear_keys: tuple[str, ...] = ()

    if provider == "ntfy":
        topic = re.sub(r"\s+", "-", str(creds.get("ntfy_topic") or "").strip())
        server = str(creds.get("ntfy_server") or "https://ntfy.sh").strip().rstrip("/")
        if not re.fullmatch(r"[A-Za-z0-9_-]{4,64}", topic):
            raise ValueError("Enter a valid ntfy topic name (4–64 letters, numbers, '-' or '_', e.g. farmpulse-alerts-7204).")
        if not server.startswith(("https://", "http://")):
            raise ValueError("ntfy server URL must start with https:// or http://.")
        updates = {"NTFY_TOPIC": topic, "NTFY_SERVER": server}
    elif provider == "telegram":
        bot_token = str(creds.get("telegram_bot_token") or "").strip()
        chat_id = str(creds.get("telegram_chat_id") or "").strip()
        if ":" not in bot_token or len(bot_token) < 15:
            raise ValueError("Enter a valid Telegram Bot Token from @BotFather.")
        if not re.fullmatch(r"(-?\d{4,20}|@[A-Za-z0-9_]{4,32})", chat_id):
            raise ValueError("Enter a valid numeric Telegram Chat ID (or @channel).")
        updates = {"TELEGRAM_BOT_TOKEN": bot_token, "TELEGRAM_CHAT_ID": chat_id}
    elif provider == "email":
        smtp_email = str(creds.get("smtp_email") or "").strip()
        smtp_pass = str(creds.get("smtp_app_password") or "").strip()
        to_email = str(creds.get("alert_to_email") or smtp_email).strip()
        smtp_host = str(creds.get("smtp_host") or "smtp.gmail.com").strip()
        smtp_port = str(creds.get("smtp_port") or "465").strip()
        if "@" not in smtp_email or "@" not in to_email:
            raise ValueError("Enter valid sender and recipient email addresses.")
        if len(smtp_pass) < 6:
            raise ValueError("Enter your Gmail / SMTP App Password (min 6 characters).")
        if not smtp_port.isdigit():
            raise ValueError("SMTP port must be numeric (e.g. 465).")
        updates = {
            "SMTP_EMAIL": smtp_email,
            "SMTP_APP_PASSWORD": smtp_pass,
            "ALERT_TO_EMAIL": to_email,
            "SMTP_HOST": smtp_host,
            "SMTP_PORT": smtp_port,
        }
    elif provider == "twilio":
        sid = str(creds.get("account_sid") or "").strip()
        tok = str(creds.get("auth_token") or "").strip()
        frm = re.sub(r"[\s\-()]+", "", str(creds.get("from_number") or "").strip())
        if not sid or len(sid) < 10:
            raise ValueError("Enter a valid Twilio Account SID (starts with AC...).")
        if not tok or len(tok) < 8:
            raise ValueError("Enter a valid Twilio Auth Token.")
        if not re.fullmatch(r"\+?[1-9]\d{6,14}", frm):
            raise ValueError("Enter a valid Twilio From Number (e.g. +15005550006).")
        if not frm.startswith("+"):
            frm = f"+{frm}"
        updates = {"TWILIO_ACCOUNT_SID": sid, "TWILIO_AUTH_TOKEN": tok, "TWILIO_FROM_NUMBER": frm}
        clear_keys = PROVIDER_ENV_KEYS["fast2sms"]
    elif provider == "fast2sms":
        api_key = str(creds.get("fast2sms_api_key") or "").strip()
        if not api_key or len(api_key) < 10:
            raise ValueError("Enter a valid Fast2SMS API Key.")
        updates = {"FAST2SMS_API_KEY": api_key}
        clear_keys = PROVIDER_ENV_KEYS["twilio"]
    else:
        raise ValueError("Unsupported alert provider. Choose ntfy, telegram, email, twilio, or fast2sms.")

    _persist_env_updates(updates, clear_keys=clear_keys)
    return get_sms_gateway_status()


def _active_channels() -> list[str]:
    _load_env_file()
    channels: list[str] = []
    if os.environ.get("NTFY_TOPIC", "").strip():
        channels.append("ntfy")
    if os.environ.get("TELEGRAM_BOT_TOKEN", "").strip() and os.environ.get("TELEGRAM_CHAT_ID", "").strip():
        channels.append("telegram")
    if os.environ.get("SMTP_EMAIL", "").strip() and os.environ.get("SMTP_APP_PASSWORD", "").strip():
        channels.append("email")
    if (
        os.environ.get("TWILIO_ACCOUNT_SID", "").strip()
        and os.environ.get("TWILIO_AUTH_TOKEN", "").strip()
        and os.environ.get("TWILIO_FROM_NUMBER", "").strip()
    ):
        channels.append("twilio")
    elif os.environ.get("FAST2SMS_API_KEY", "").strip():
        channels.append("fast2sms")
    return channels


def get_sms_gateway_status() -> dict[str, Any]:
    channels = _active_channels()
    if channels:
        labels = {
            "ntfy": "ntfy Phone App",
            "telegram": "Telegram Bot",
            "email": "Email (SMTP)",
            "twilio": "Twilio SMS",
            "fast2sms": "Fast2SMS",
        }
        readable = ", ".join(labels.get(c, c) for c in channels)
        return {
            "configured": True,
            "provider": channels[0] if len(channels) == 1 else "+".join(channels),
            "active_channels": channels,
            "message": f"Phone alerts ready via {readable}.",
        }

    return {
        "configured": False,
        "provider": None,
        "active_channels": [],
        "message": (
            "No phone alert channel configured yet. Open 'Configure Phone Alert Channel' below to set up "
            "ntfy Phone App (free, no signup), Telegram Bot (free), Email, Twilio SMS, or Fast2SMS."
        ),
    }


def _send_via_ntfy(alert: dict[str, Any], body: str) -> str:
    topic = os.environ["NTFY_TOPIC"].strip()
    server = os.environ.get("NTFY_SERVER", "https://ntfy.sh").strip().rstrip("/")
    priority = 5 if alert.get("severity") == "high" else 4 if alert.get("severity") == "warning" else 3
    payload_bytes = json.dumps({
        "topic": topic,
        "title": alert.get("title") or "FarmPulse AI Alert",
        "message": body,
        "priority": priority,
        "tags": ["seedling", "rotating_light"] if alert.get("severity") == "high" else ["seedling"],
    }).encode("utf-8")

    req = Request(
        server,
        data=payload_bytes,
        method="POST",
        headers={"Content-Type": "application/json", "User-Agent": "FarmPulseAI/1.0"},
    )
    with urlopen(req, timeout=12) as resp:
        res_data = json.loads(resp.read().decode("utf-8"))
    return str(res_data.get("id") or "ntfy_sent")


def _send_via_telegram(body: str) -> str:
    token = os.environ["TELEGRAM_BOT_TOKEN"].strip()
    chat_id = os.environ["TELEGRAM_CHAT_ID"].strip()
    url = f"https://api.telegram.org/bot{token}/sendMessage"
    payload_bytes = json.dumps({"chat_id": chat_id, "text": body}).encode("utf-8")
    req = Request(url, data=payload_bytes, method="POST", headers={"Content-Type": "application/json"})
    with urlopen(req, timeout=12) as resp:
        res_data = json.loads(resp.read().decode("utf-8"))
    if not res_data.get("ok"):
        raise RuntimeError(str(res_data.get("description") or "Telegram API error"))
    return str((res_data.get("result") or {}).get("message_id") or "telegram_sent")


def _send_via_email(subject: str, body: str) -> str:
    smtp_email = os.environ["SMTP_EMAIL"].strip()
    smtp_pass = os.environ["SMTP_APP_PASSWORD"].strip()
    to_email = os.environ.get("ALERT_TO_EMAIL", smtp_email).strip()
    smtp_host = os.environ.get("SMTP_HOST", "smtp.gmail.com").strip()
    smtp_port = int(os.environ.get("SMTP_PORT", "465").strip())

    msg = EmailMessage()
    msg["Subject"] = f"FarmPulse AI: {subject}"
    msg["From"] = smtp_email
    msg["To"] = to_email
    msg.set_content(body)

    with smtplib.SMTP_SSL(smtp_host, smtp_port, timeout=12) as smtp:
        smtp.login(smtp_email, smtp_pass)
        smtp.send_message(msg)
    return f"email:{_mask_email(to_email)}"


def _send_via_twilio(to_phone: str, body: str) -> str:
    sid = os.environ["TWILIO_ACCOUNT_SID"].strip()
    token = os.environ["TWILIO_AUTH_TOKEN"].strip()
    from_num = os.environ["TWILIO_FROM_NUMBER"].strip()

    url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json"
    form_bytes = urlencode({"To": to_phone, "From": from_num, "Body": body}).encode("utf-8")
    auth_b64 = base64.b64encode(f"{sid}:{token}".encode("utf-8")).decode("ascii")

    req = Request(
        url,
        data=form_bytes,
        method="POST",
        headers={"Authorization": f"Basic {auth_b64}", "Content-Type": "application/x-www-form-urlencoded"},
    )
    with urlopen(req, timeout=12) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    return str(payload.get("sid") or "twilio_sent")


def _send_via_fast2sms(to_phone: str, body: str) -> str:
    api_key = os.environ["FAST2SMS_API_KEY"].strip()
    digits = re.sub(r"\D", "", to_phone)
    if digits.startswith("91") and len(digits) == 12:
        digits = digits[2:]

    url = "https://www.fast2sms.com/dev/bulkV2"
    payload_bytes = json.dumps({
        "route": "q",
        "message": body,
        "language": "english",
        "numbers": digits,
    }).encode("utf-8")

    req = Request(
        url,
        data=payload_bytes,
        method="POST",
        headers={"authorization": api_key, "Content-Type": "application/json"},
    )
    with urlopen(req, timeout=12) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    if not payload.get("return"):
        raise RuntimeError(str(payload.get("message") or "Fast2SMS rejected request"))
    return str(payload.get("request_id") or "fast2sms_sent")


def _resolve_farmer_phone(db, user_id: str | None, target_phone: str | None) -> str | None:
    if target_phone:
        return target_phone
    if user_id:
        row = db.execute("SELECT phone_number FROM users WHERE user_id = ?", (user_id,)).fetchone()
        if row and row["phone_number"]:
            return row["phone_number"]
    row = db.execute(
        "SELECT phone_number FROM users WHERE phone_number IS NOT NULL AND phone_number != '' ORDER BY created_at DESC LIMIT 1"
    ).fetchone()
    return row["phone_number"] if row and row["phone_number"] else None


def dispatch_sms_for_alert(db, alert: dict[str, Any], target_phone: str | None = None) -> dict[str, Any]:
    """
    Dispatch alert notification across configured phone channels (ntfy, Telegram, Email, Twilio, Fast2SMS).
    Logs every delivery attempt in `sms_deliveries` and suppresses duplicates per channel + unresolved alert.
    """
    alert_id = alert["alert_id"]
    user_id = alert.get("user_id")
    dedup_key = alert.get("dedup_key")
    now = _now_iso()

    phone = _resolve_farmer_phone(db, user_id, target_phone)
    masked_phone = mask_phone(phone) if phone else None
    sms_body = f"FarmPulse AI - {alert['title']}\n{alert.get('push_body') or alert['message']}\nAction: {alert.get('corrective_action', '')[:160]}"

    gw = get_sms_gateway_status()
    channels = gw.get("active_channels", [])

    # Build concrete send targets for every active channel
    targets: list[tuple[str, str, Any]] = []
    for ch in channels:
        if ch == "ntfy":
            topic = os.environ["NTFY_TOPIC"].strip()
            targets.append(("ntfy", f"ntfy:{_mask_value(topic, 4, 2)}", lambda: _send_via_ntfy(alert, sms_body)))
        elif ch == "telegram":
            chat_id = os.environ["TELEGRAM_CHAT_ID"].strip()
            targets.append(("telegram", f"tg:{_mask_value(chat_id, 2, 3)}", lambda: _send_via_telegram(sms_body)))
        elif ch == "email":
            to_email = os.environ.get("ALERT_TO_EMAIL", os.environ["SMTP_EMAIL"]).strip()
            targets.append(("email", _mask_email(to_email), lambda: _send_via_email(alert["title"], sms_body)))
        elif ch == "twilio" and phone:
            targets.append(("twilio", masked_phone or "--", lambda p=phone: _send_via_twilio(p, sms_body)))
        elif ch == "fast2sms" and phone:
            targets.append(("fast2sms", masked_phone or "--", lambda p=phone: _send_via_fast2sms(p, sms_body)))

    if not targets:
        if not phone and not channels:
            return {
                "status": "no_phone",
                "sent_count": 0,
                "message": "Alert saved. Sign in with your mobile number or configure a free phone alert channel (ntfy / Telegram / Email).",
            }
        db.execute(
            """
            INSERT INTO sms_deliveries (alert_id, user_id, phone_preview, provider, delivery_status, sms_body, error_message, created_at)
            VALUES (?, ?, ?, 'unconfigured', 'not_configured', ?, ?, ?)
            """,
            (alert_id, user_id, masked_phone or "--", sms_body[:400], gw["message"], now),
        )
        return {
            "status": "not_configured",
            "sent_count": 0,
            "phone_preview": masked_phone,
            "sms_body": sms_body,
            "message": f"Prepared alert for {masked_phone or 'farmer'}, but no phone alert channel is configured yet ({gw['message']})",
        }

    sent_count = 0
    skipped_count = 0
    failed_count = 0
    last_provider = targets[0][0]
    last_preview = targets[0][1]
    last_msg_id = None
    last_err = None

    for provider, preview, sender_fn in targets:
        last_provider = provider
        last_preview = preview
        already_sent = db.execute(
            """
            SELECT 1 FROM sms_deliveries sd
            JOIN agricultural_alerts aa ON aa.alert_id = sd.alert_id
            WHERE sd.phone_preview = ?
              AND sd.provider = ?
              AND sd.delivery_status = 'sent'
              AND (sd.alert_id = ? OR (? IS NOT NULL AND aa.dedup_key = ? AND aa.status != 'resolved'))
            LIMIT 1
            """,
            (preview, provider, alert_id, dedup_key, dedup_key),
        ).fetchone()

        if already_sent:
            skipped_count += 1
            db.execute(
                """
                INSERT INTO sms_deliveries (alert_id, user_id, phone_preview, provider, delivery_status, sms_body, error_message, created_at)
                VALUES (?, ?, ?, ?, 'skipped_duplicate', ?, 'Duplicate phone alert suppressed.', ?)
                """,
                (alert_id, user_id, preview, provider, sms_body[:400], now),
            )
            continue

        try:
            msg_id = sender_fn()
            sent_count += 1
            last_msg_id = msg_id
            db.execute(
                """
                INSERT INTO sms_deliveries (alert_id, user_id, phone_preview, provider, delivery_status, provider_message_id, sms_body, created_at)
                VALUES (?, ?, ?, ?, 'sent', ?, ?, ?)
                """,
                (alert_id, user_id, preview, provider, msg_id, sms_body[:400], now),
            )
        except (HTTPError, URLError, TimeoutError, OSError, RuntimeError, ValueError, smtplib.SMTPException) as exc:
            failed_count += 1
            last_err = str(exc)
            db.execute(
                """
                INSERT INTO sms_deliveries (alert_id, user_id, phone_preview, provider, delivery_status, sms_body, error_message, created_at)
                VALUES (?, ?, ?, ?, 'failed', ?, ?, ?)
                """,
                (alert_id, user_id, preview, provider, sms_body[:400], str(exc)[:400], now),
            )

    if sent_count > 0:
        return {
            "status": "sent",
            "sent_count": sent_count,
            "phone_preview": last_preview,
            "provider": last_provider,
            "provider_message_id": last_msg_id,
            "message": f"Phone alert sent via {last_provider} ({last_preview}).",
        }
    if skipped_count > 0 and failed_count == 0:
        return {
            "status": "skipped_duplicate",
            "sent_count": 0,
            "phone_preview": last_preview,
            "message": "Duplicate unresolved phone alert suppressed.",
        }
    return {
        "status": "failed",
        "sent_count": 0,
        "phone_preview": last_preview,
        "message": f"Phone alert delivery failed ({last_provider}): {last_err}",
    }
