"""
Server-side Mobile & Browser Push Notification Service.

Supports two real push transports:
1. W3C VAPID Web Push (via `pywebpush` + `py_vapid`) — works out-of-the-box on
   Android Chrome/Edge and Windows Desktop Chrome/Edge with auto-generated
   ECDSA P-256 VAPID keys stored on the server (`vapid_keys.json`).
2. Firebase Cloud Messaging HTTP v1 (via `firebase_admin`) — automatically
   activated when server credentials (`firebase-service-account.json` /
   `FIREBASE_SERVICE_ACCOUNT_PATH`) and `firebase_web_config.json` are provided.

Security & Honesty Rules:
- Private keys (VAPID private key & Firebase service account) NEVER leave the server.
- Never simulates or claims `sent` if push delivery fails or credentials are missing.
"""

from __future__ import annotations

import base64
from datetime import datetime, timezone
import json
import os
from pathlib import Path
from typing import Any

from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
import firebase_admin
from firebase_admin import credentials, messaging
from py_vapid import Vapid
from pywebpush import WebPushException, webpush

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_SERVICE_ACCOUNT_FILE = BASE_DIR / "firebase-service-account.json"
DEFAULT_WEB_CONFIG_FILE = BASE_DIR / "firebase_web_config.json"
VAPID_KEYS_FILE = BASE_DIR / "vapid_keys.json"

_firebase_app = None
_firebase_init_error: str | None = None
_cached_vapid: dict[str, str] | None = None


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _ensure_vapid_keys() -> dict[str, str]:
    """Load or generate a persistent ECDSA P-256 VAPID keypair on the server."""
    global _cached_vapid
    if _cached_vapid is not None:
        return _cached_vapid

    env_priv = os.environ.get("VAPID_PRIVATE_KEY", "").strip()
    env_pub = os.environ.get("VAPID_PUBLIC_KEY", "").strip()
    if env_priv and env_pub:
        _cached_vapid = {"private_pem": env_priv, "public_key": env_pub}
        return _cached_vapid

    if VAPID_KEYS_FILE.is_file():
        try:
            saved = json.loads(VAPID_KEYS_FILE.read_text(encoding="utf-8"))
            if saved.get("private_pem") and saved.get("public_key"):
                _cached_vapid = {
                    "private_pem": saved["private_pem"],
                    "public_key": saved["public_key"],
                }
                return _cached_vapid
        except (OSError, json.JSONDecodeError):
            pass

    vapid = Vapid()
    vapid.generate_keys()
    private_pem = vapid.private_pem().decode("utf-8")
    raw_pub = vapid.public_key.public_bytes(
        encoding=Encoding.X962,
        format=PublicFormat.UncompressedPoint,
    )
    public_b64 = base64.urlsafe_b64encode(raw_pub).rstrip(b"=").decode("ascii")

    data = {"private_pem": private_pem, "public_key": public_b64, "created_at": _now_iso()}
    VAPID_KEYS_FILE.write_text(json.dumps(data, indent=2), encoding="utf-8")
    _cached_vapid = {"private_pem": private_pem, "public_key": public_b64}
    return _cached_vapid


def _load_service_account_source() -> tuple[Any | None, str | None]:
    raw_json = os.environ.get("FIREBASE_SERVICE_ACCOUNT_JSON", "").strip()
    if raw_json:
        try:
            return json.loads(raw_json), "FIREBASE_SERVICE_ACCOUNT_JSON"
        except json.JSONDecodeError:
            return None, "Invalid JSON in FIREBASE_SERVICE_ACCOUNT_JSON"

    for env_name in ("FIREBASE_SERVICE_ACCOUNT_PATH", "GOOGLE_APPLICATION_CREDENTIALS"):
        path_str = os.environ.get(env_name, "").strip()
        if path_str:
            p = Path(path_str)
            if p.is_file():
                return str(p), env_name
            return None, f"{env_name} points to a missing file: {path_str}"

    if DEFAULT_SERVICE_ACCOUNT_FILE.is_file():
        return str(DEFAULT_SERVICE_ACCOUNT_FILE), "firebase-service-account.json"

    return None, None


def get_public_web_config() -> dict[str, Any]:
    raw = os.environ.get("FIREBASE_WEB_CONFIG_JSON", "").strip()
    cfg: dict[str, Any] = {}
    if raw:
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, dict):
                cfg = parsed
        except json.JSONDecodeError:
            cfg = {}
    elif DEFAULT_WEB_CONFIG_FILE.is_file():
        try:
            parsed = json.loads(DEFAULT_WEB_CONFIG_FILE.read_text(encoding="utf-8"))
            if isinstance(parsed, dict):
                cfg = parsed
        except (OSError, json.JSONDecodeError):
            cfg = {}

    vapid_key = os.environ.get("FIREBASE_VAPID_KEY", "").strip() or str(cfg.get("vapidKey") or "").strip()
    public_keys = ("apiKey", "authDomain", "projectId", "storageBucket", "messagingSenderId", "appId")
    sanitized = {k: cfg[k] for k in public_keys if cfg.get(k)}
    required_ready = all(sanitized.get(k) for k in ("apiKey", "projectId", "messagingSenderId", "appId")) and bool(vapid_key)

    return {
        "web_configured": required_ready,
        "firebase_config": sanitized if required_ready else None,
        "vapid_key": vapid_key if required_ready else None,
    }


def _ensure_firebase_app() -> tuple[bool, str | None]:
    global _firebase_app, _firebase_init_error

    if _firebase_app is not None:
        return True, None

    if firebase_admin._apps:
        _firebase_app = firebase_admin.get_app()
        return True, None

    source, label = _load_service_account_source()
    if source is None:
        if label and label.startswith(("Invalid", "FIREBASE_", "GOOGLE_")):
            _firebase_init_error = label
        else:
            _firebase_init_error = (
                "Optional Firebase Admin credentials not set; using built-in W3C VAPID Web Push."
            )
        return False, _firebase_init_error

    try:
        cred = credentials.Certificate(source)
        _firebase_app = firebase_admin.initialize_app(cred)
        _firebase_init_error = None
        return True, None
    except Exception as exc:
        _firebase_init_error = f"Firebase initialization failed ({label}): {exc}"
        return False, _firebase_init_error


def get_push_status() -> dict[str, Any]:
    vapid_keys = _ensure_vapid_keys()
    fcm_ok, fcm_reason = _ensure_firebase_app()
    web_info = get_public_web_config()
    fcm_fully_ready = bool(fcm_ok and web_info["web_configured"])

    return {
        "push_ready": True,
        "webpush_ready": True,
        "vapid_public_key": vapid_keys["public_key"],
        "active_provider": "fcm_and_webpush" if fcm_fully_ready else "vapid_webpush",
        "server_configured": fcm_ok,
        "server_message": (
            "FCM HTTP v1 + W3C VAPID Web Push both ready."
            if fcm_fully_ready
            else f"W3C VAPID Web Push ready for Chrome/Edge on Android & Desktop. ({fcm_reason})"
        ),
        **web_info,
    }


def mask_token_preview(token: str) -> str:
    if token.startswith("{"):
        try:
            sub = json.loads(token)
            endpoint = str(sub.get("endpoint") or "")
            host = endpoint.split("/")[2] if endpoint.count("/") >= 2 else "webpush"
            tail = endpoint[-10:] if len(endpoint) > 10 else endpoint
            return f"WebPush({host}...{tail})"
        except json.JSONDecodeError:
            pass
    if len(token) <= 14:
        return token
    return f"{token[:8]}...{token[-6:]}"


def _parse_webpush_subscription(token: str) -> dict[str, Any] | None:
    if not token.startswith("{"):
        return None
    try:
        obj = json.loads(token)
        if isinstance(obj, dict) and obj.get("endpoint") and isinstance(obj.get("keys"), dict):
            return obj
    except json.JSONDecodeError:
        return None
    return None


def dispatch_push_for_alert(db, alert: dict[str, Any]) -> dict[str, Any]:
    """
    Send real push notifications for an agricultural alert to all active
    devices associated with the alert's user (or active registered devices if
    user_id is None). Supports both W3C VAPID WebPush subscriptions and FCM tokens.
    """
    alert_id = alert["alert_id"]
    user_id = alert.get("user_id")
    dedup_key = alert.get("dedup_key")

    if user_id:
        devices = db.execute(
            "SELECT id, token, device_name, platform FROM device_tokens WHERE is_active = 1 AND (user_id = ? OR user_id IS NULL)",
            (user_id,),
        ).fetchall()
    else:
        devices = db.execute(
            "SELECT id, token, device_name, platform FROM device_tokens WHERE is_active = 1"
        ).fetchall()

    if not devices:
        return {
            "status": "no_devices",
            "sent_count": 0,
            "failed_count": 0,
            "not_configured_count": 0,
            "skipped_duplicate_count": 0,
            "message": "Alert saved. Click Enable Mobile Push to register your browser/phone for live push delivery.",
        }

    vapid_keys = _ensure_vapid_keys()
    fcm_ok, fcm_reason = _ensure_firebase_app()

    sent_count = 0
    failed_count = 0
    not_configured_count = 0
    skipped_duplicate_count = 0
    now = _now_iso()

    alert_url = f"/alerts/{alert_id}"
    push_body = alert.get("push_body") or alert["message"]

    data_payload = {
        "alert_id": str(alert_id),
        "alert_type": str(alert.get("alert_type") or ""),
        "severity": str(alert.get("severity") or "warning"),
        "field_name": str(alert.get("field_name") or ""),
        "crop": str(alert.get("crop") or ""),
        "applied_water_liters": str(alert.get("applied_water_liters") if alert.get("applied_water_liters") is not None else ""),
        "recommended_water_liters": str(alert.get("recommended_water_liters") if alert.get("recommended_water_liters") is not None else ""),
        "excess_water_liters": str(alert.get("excess_water_liters") if alert.get("excess_water_liters") is not None else ""),
        "excess_percentage": str(alert.get("excess_percentage") if alert.get("excess_percentage") is not None else ""),
        "created_at": str(alert.get("created_at") or now),
        "url": alert_url,
        "title": str(alert["title"]),
        "body": str(push_body),
    }

    for dev in devices:
        dev_id = dev["id"]
        token = dev["token"]
        preview = mask_token_preview(token)

        already_sent = db.execute(
            """
            SELECT 1 FROM notification_deliveries nd
            JOIN agricultural_alerts aa ON aa.alert_id = nd.alert_id
            WHERE nd.device_token_id = ?
              AND nd.delivery_status = 'sent'
              AND (nd.alert_id = ? OR (? IS NOT NULL AND aa.dedup_key = ? AND aa.status != 'resolved'))
            LIMIT 1
            """,
            (dev_id, alert_id, dedup_key, dedup_key),
        ).fetchone()

        if already_sent:
            skipped_duplicate_count += 1
            db.execute(
                """
                INSERT INTO notification_deliveries (alert_id, device_token_id, token_preview, provider, delivery_status, error_message, created_at)
                VALUES (?, ?, ?, 'push', 'skipped_duplicate', 'Duplicate notification suppressed.', ?)
                """,
                (alert_id, dev_id, preview, now),
            )
            continue

        subscription = _parse_webpush_subscription(token)
        if subscription is not None:
            wp_payload = json.dumps({
                "notification": {
                    "title": alert["title"],
                    "body": push_body,
                    "icon": "/static/icons/farmpulse-192.svg",
                },
                "data": data_payload,
            })
            try:
                resp = webpush(
                    subscription_info=subscription,
                    data=wp_payload,
                    vapid_private_key=vapid_keys["private_pem"],
                    vapid_claims={"sub": "mailto:alerts@farmpulse.local"},
                    timeout=10,
                )
                sent_count += 1
                db.execute(
                    """
                    INSERT INTO notification_deliveries (alert_id, device_token_id, token_preview, provider, delivery_status, provider_message_id, created_at)
                    VALUES (?, ?, ?, 'vapid_webpush', 'sent', ?, ?)
                    """,
                    (alert_id, dev_id, preview, f"HTTP {resp.status_code}", now),
                )
            except WebPushException as exc:
                failed_count += 1
                status_code = exc.response.status_code if exc.response is not None else None
                if status_code in (404, 410):
                    db.execute("UPDATE device_tokens SET is_active = 0, updated_at = ? WHERE id = ?", (now, dev_id))
                db.execute(
                    """
                    INSERT INTO notification_deliveries (alert_id, device_token_id, token_preview, provider, delivery_status, error_message, created_at)
                    VALUES (?, ?, ?, 'vapid_webpush', 'failed', ?, ?)
                    """,
                    (alert_id, dev_id, preview, str(exc)[:500], now),
                )
            except Exception as exc:
                failed_count += 1
                db.execute(
                    """
                    INSERT INTO notification_deliveries (alert_id, device_token_id, token_preview, provider, delivery_status, error_message, created_at)
                    VALUES (?, ?, ?, 'vapid_webpush', 'failed', ?, ?)
                    """,
                    (alert_id, dev_id, preview, str(exc)[:500], now),
                )
            continue

        # Legacy / native FCM device token path
        if not fcm_ok:
            not_configured_count += 1
            db.execute(
                """
                INSERT INTO notification_deliveries (alert_id, device_token_id, token_preview, provider, delivery_status, error_message, created_at)
                VALUES (?, ?, ?, 'fcm_http_v1', 'not_configured', ?, ?)
                """,
                (alert_id, dev_id, preview, fcm_reason, now),
            )
            continue

        msg = messaging.Message(
            token=token,
            notification=messaging.Notification(title=alert["title"], body=push_body),
            data=data_payload,
            android=messaging.AndroidConfig(
                priority="high",
                notification=messaging.AndroidNotification(
                    title=alert["title"],
                    body=push_body,
                    sound="default",
                    channel_id="farmpulse_alerts",
                    click_action="OPEN_ALERT_DETAILS",
                ),
            ),
            webpush=messaging.WebpushConfig(
                headers={"Urgency": "high"},
                notification=messaging.WebpushNotification(
                    title=alert["title"],
                    body=push_body,
                    icon="/static/icons/farmpulse-192.svg",
                    vibrate=[200, 100, 200],
                    require_interaction=True,
                    data={"url": alert_url, "alert_id": alert_id},
                    actions=[messaging.WebpushNotificationAction(action="view_details", title="View Details")],
                ),
                fcm_options=messaging.WebpushFCMOptions(link=alert_url),
            ),
        )

        try:
            message_id = messaging.send(msg)
            sent_count += 1
            db.execute(
                """
                INSERT INTO notification_deliveries (alert_id, device_token_id, token_preview, provider, delivery_status, provider_message_id, created_at)
                VALUES (?, ?, ?, 'fcm_http_v1', 'sent', ?, ?)
                """,
                (alert_id, dev_id, preview, str(message_id), now),
            )
        except Exception as exc:
            failed_count += 1
            err_str = str(exc)
            if "Unregistered" in err_str or "registration-token-not-registered" in err_str or "Requested entity was not found" in err_str:
                db.execute("UPDATE device_tokens SET is_active = 0, updated_at = ? WHERE id = ?", (now, dev_id))
            db.execute(
                """
                INSERT INTO notification_deliveries (alert_id, device_token_id, token_preview, provider, delivery_status, error_message, created_at)
                VALUES (?, ?, ?, 'fcm_http_v1', 'failed', ?, ?)
                """,
                (alert_id, dev_id, preview, err_str[:500], now),
            )

    overall_status = (
        "sent" if sent_count > 0
        else "not_configured" if not_configured_count > 0
        else "skipped_duplicate" if skipped_duplicate_count > 0
        else "failed"
    )

    return {
        "status": overall_status,
        "sent_count": sent_count,
        "failed_count": failed_count,
        "not_configured_count": not_configured_count,
        "skipped_duplicate_count": skipped_duplicate_count,
        "message": (
            f"Push delivered to {sent_count} registered device(s)."
            if sent_count > 0
            else (fcm_reason or "Push delivery failed or skipped; inspect delivery history.")
        ),
    }
