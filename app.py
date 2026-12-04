from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import urlopen
import json
import math
import os
import random
import secrets
import socket
import sqlite3
import uuid

from flask import Flask, Response, has_request_context, jsonify, render_template, request, session
from werkzeug.security import check_password_hash, generate_password_hash

from leaf_analyzer import MODEL_BACKEND as LEAF_MODEL_BACKEND, analyze_leaf_image
from ml_crop_service import get_ml_model_info, predict_crop_suitability
from sms_service import dispatch_sms_for_alert, get_sms_gateway_status, mask_phone, normalize_phone_number, save_sms_gateway_config

app = Flask(__name__)

BASE_DIR = Path(__file__).resolve().parent
DATABASE = BASE_DIR / "farmpulse.db"
GUIDANCE_FILE = BASE_DIR / "crop_guidance.json"
SECRET_FILE = BASE_DIR / ".flask_secret"


def _load_secret_key() -> str:
    env_key = os.environ.get("FARMPULSE_SECRET_KEY")
    if env_key:
        return env_key
    try:
        if SECRET_FILE.exists():
            stored = SECRET_FILE.read_text(encoding="utf-8").strip()
            if stored:
                return stored
        generated = secrets.token_hex(32)
        SECRET_FILE.write_text(generated, encoding="utf-8")
        return generated
    except OSError:
        return secrets.token_hex(32)


app.secret_key = _load_secret_key()
app.config["MAX_CONTENT_LENGTH"] = 6 * 1024 * 1024  # 6 MB upload cap

ALLOWED_CROPS = {"Maize", "Paddy", "Cotton", "Groundnut", "Ragi"}
ALLOWED_IRRIGATION_METHODS = {
    "Drip": 0.90,
    "Sprinkler": 0.75,
    "Flood / Furrow": 0.55,
}

# Standard FAO-56 mid-season screening crop coefficients (Kc) & target soil moisture bands
CROP_WATER_PROFILES = {
    "Maize": {"kc": 1.05, "target_moisture_min": 35, "target_moisture_max": 70, "note": "Sensitive during tasseling & grain filling"},
    "Paddy": {"kc": 1.15, "target_moisture_min": 55, "target_moisture_max": 85, "note": "High water demand; maintain shallow standing water or saturated root zone"},
    "Cotton": {"kc": 1.10, "target_moisture_min": 32, "target_moisture_max": 68, "note": "Avoid waterlogging; peak demand at flowering & boll development"},
    "Groundnut": {"kc": 0.95, "target_moisture_min": 30, "target_moisture_max": 65, "note": "Moderate water demand; sensitive to excess moisture during pod maturity"},
    "Ragi": {"kc": 0.95, "target_moisture_min": 28, "target_moisture_max": 65, "note": "Drought-tolerant millet; benefits from protective irrigation at flowering"},
}

SQ_METERS_PER_ACRE = 4046.86
FALLBACK_REFERENCE_ET0_MM = 4.5  # Used transparently only when live Open-Meteo ET0 is unavailable
AGMARKNET_RESOURCE_ID = "9ef84268-d588-465a-a308-a864a43d0070"

SAMPLE_MANDI_PRICES = [
    {"crop": "Maize", "market_name": "Davangere APMC", "state": "Karnataka", "min_price": 1950, "max_price": 2280, "modal_price": 2140, "unit": "INR/Quintal", "price_date": "Reference Snapshot"},
    {"crop": "Paddy", "market_name": "Mandya APMC", "state": "Karnataka", "min_price": 2180, "max_price": 2540, "modal_price": 2360, "unit": "INR/Quintal", "price_date": "Reference Snapshot"},
    {"crop": "Cotton", "market_name": "Raichur APMC", "state": "Karnataka", "min_price": 6600, "max_price": 7350, "modal_price": 7020, "unit": "INR/Quintal", "price_date": "Reference Snapshot"},
    {"crop": "Groundnut", "market_name": "Chitradurga APMC", "state": "Karnataka", "min_price": 5650, "max_price": 6420, "modal_price": 6100, "unit": "INR/Quintal", "price_date": "Reference Snapshot"},
    {"crop": "Ragi", "market_name": "Bengaluru APMC", "state": "Karnataka", "min_price": 3450, "max_price": 4100, "modal_price": 3820, "unit": "INR/Quintal", "price_date": "Reference Snapshot"},
]


# ---------------- DATABASE ----------------

@contextmanager
def get_db():
    db = sqlite3.connect(DATABASE)
    db.row_factory = sqlite3.Row
    try:
        with db:
            yield db
    finally:
        db.close()


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _ensure_column(db, table: str, column: str, definition: str):
    existing = {row["name"] for row in db.execute(f"PRAGMA table_info({table})").fetchall()}
    if column not in existing:
        db.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")


def initialize_database():
    with get_db() as db:
        db.execute("""
            CREATE TABLE IF NOT EXISTS analyses (
                analysis_id TEXT PRIMARY KEY,
                created_at TEXT NOT NULL,
                crop TEXT NOT NULL,
                moisture REAL NOT NULL,
                ph REAL NOT NULL,
                nitrogen REAL NOT NULL,
                phosphorus REAL NOT NULL,
                potassium REAL NOT NULL,
                latitude REAL,
                longitude REAL,
                weather_json TEXT NOT NULL DEFAULT '{}',
                health_score INTEGER NOT NULL DEFAULT -1,
                health_status TEXT NOT NULL DEFAULT 'Satellite data not connected'
            )
        """)
        _ensure_column(db, "analyses", "weather_json", "TEXT NOT NULL DEFAULT '{}'")
        _ensure_column(db, "analyses", "health_score", "INTEGER NOT NULL DEFAULT -1")
        _ensure_column(db, "analyses", "health_status", "TEXT NOT NULL DEFAULT 'Satellite data not connected'")
        _ensure_column(db, "analyses", "field_name", "TEXT NOT NULL DEFAULT 'Main Field'")
        _ensure_column(db, "analyses", "data_source", "TEXT NOT NULL DEFAULT 'manual'")
        _ensure_column(db, "analyses", "user_id", "TEXT")

        db.execute("""
            CREATE TABLE IF NOT EXISTS feedback (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                analysis_id TEXT,
                created_at TEXT NOT NULL,
                helpful TEXT NOT NULL,
                completed TEXT NOT NULL,
                comments TEXT
            )
        """)

        db.execute("""
            CREATE TABLE IF NOT EXISTS users (
                user_id TEXT PRIMARY KEY,
                username TEXT UNIQUE NOT NULL,
                full_name TEXT NOT NULL,
                phone_number TEXT,
                role TEXT NOT NULL DEFAULT 'farmer',
                password_hash TEXT NOT NULL,
                preferred_lang TEXT NOT NULL DEFAULT 'en',
                created_at TEXT NOT NULL
            )
        """)
        _ensure_column(db, "users", "phone_number", "TEXT")

        db.execute("""
            CREATE TABLE IF NOT EXISTS fields (
                field_id TEXT PRIMARY KEY,
                user_id TEXT,
                name TEXT NOT NULL,
                crop TEXT NOT NULL,
                area_acres REAL NOT NULL,
                soil_type TEXT NOT NULL DEFAULT 'Loam',
                irrigation_method TEXT NOT NULL DEFAULT 'Drip',
                latitude REAL,
                longitude REAL,
                created_at TEXT NOT NULL
            )
        """)

        db.execute("""
            CREATE TABLE IF NOT EXISTS water_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                field_id TEXT,
                field_name TEXT NOT NULL,
                crop TEXT NOT NULL,
                area_acres REAL NOT NULL,
                soil_moisture REAL,
                irrigation_method TEXT NOT NULL,
                water_applied_liters REAL NOT NULL,
                recommended_liters REAL NOT NULL,
                baseline_liters REAL NOT NULL,
                water_saved_liters REAL NOT NULL,
                over_irrigation INTEGER NOT NULL DEFAULT 0,
                alert_reason TEXT,
                data_source TEXT NOT NULL DEFAULT 'manual',
                created_at TEXT NOT NULL
            )
        """)

        db.execute("""
            CREATE TABLE IF NOT EXISTS market_prices (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                crop TEXT NOT NULL,
                market_name TEXT NOT NULL,
                state TEXT NOT NULL,
                min_price REAL NOT NULL,
                max_price REAL NOT NULL,
                modal_price REAL NOT NULL,
                unit TEXT NOT NULL DEFAULT 'INR/Quintal',
                price_date TEXT NOT NULL,
                data_source TEXT NOT NULL DEFAULT 'farmer_entry',
                created_at TEXT NOT NULL
            )
        """)

        db.execute("""
            CREATE TABLE IF NOT EXISTS leaf_scans (
                scan_id TEXT PRIMARY KEY,
                created_at TEXT NOT NULL,
                crop TEXT NOT NULL,
                field_name TEXT,
                filename TEXT,
                model_backend TEXT NOT NULL,
                condition_code TEXT NOT NULL,
                condition TEXT NOT NULL,
                severity TEXT NOT NULL,
                severity_code TEXT NOT NULL,
                healthy_green_pct REAL NOT NULL,
                chlorosis_yellow_pct REAL NOT NULL,
                necrotic_spot_pct REAL NOT NULL,
                pale_damage_pct REAL NOT NULL,
                mean_exg REAL NOT NULL,
                metrics_json TEXT NOT NULL,
                recommendations_json TEXT NOT NULL
            )
        """)

        db.execute("""
            CREATE TABLE IF NOT EXISTS notifications (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at TEXT NOT NULL,
                category TEXT NOT NULL,
                severity TEXT NOT NULL,
                title TEXT NOT NULL,
                message TEXT NOT NULL,
                is_read INTEGER NOT NULL DEFAULT 0,
                alert_id TEXT
            )
        """)
        _ensure_column(db, "notifications", "alert_id", "TEXT")

        db.execute("""
            CREATE TABLE IF NOT EXISTS device_tokens (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                token TEXT UNIQUE NOT NULL,
                user_id TEXT,
                device_name TEXT NOT NULL DEFAULT 'Android Browser',
                platform TEXT NOT NULL DEFAULT 'android_web',
                is_active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        """)

        db.execute("""
            CREATE TABLE IF NOT EXISTS agricultural_alerts (
                alert_id TEXT PRIMARY KEY,
                created_at TEXT NOT NULL,
                user_id TEXT,
                alert_type TEXT NOT NULL,
                severity TEXT NOT NULL,
                title TEXT NOT NULL,
                message TEXT NOT NULL,
                field_name TEXT,
                crop TEXT,
                applied_water_liters REAL,
                recommended_water_liters REAL,
                excess_water_liters REAL,
                excess_percentage REAL,
                corrective_action TEXT NOT NULL,
                dedup_key TEXT,
                status TEXT NOT NULL DEFAULT 'unread',
                read_at TEXT,
                resolved_at TEXT,
                metadata_json TEXT NOT NULL DEFAULT '{}'
            )
        """)

        db.execute("""
            CREATE TABLE IF NOT EXISTS notification_deliveries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                alert_id TEXT NOT NULL,
                device_token_id INTEGER,
                token_preview TEXT,
                provider TEXT NOT NULL DEFAULT 'fcm_http_v1',
                delivery_status TEXT NOT NULL,
                provider_message_id TEXT,
                error_message TEXT,
                created_at TEXT NOT NULL
            )
        """)

        db.execute("""
            CREATE TABLE IF NOT EXISTS sms_deliveries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                alert_id TEXT NOT NULL,
                user_id TEXT,
                phone_preview TEXT,
                provider TEXT NOT NULL,
                delivery_status TEXT NOT NULL,
                provider_message_id TEXT,
                sms_body TEXT,
                error_message TEXT,
                created_at TEXT NOT NULL
            )
        """)

        # Seed a default plot only when fields table is empty
        if db.execute("SELECT COUNT(*) FROM fields").fetchone()[0] == 0:
            db.execute(
                """
                INSERT INTO fields (field_id, user_id, name, crop, area_acres, soil_type, irrigation_method, latitude, longitude, created_at)
                VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (str(uuid.uuid4()), "Main Field", "Maize", 2.0, "Red Loam", "Drip", 12.9716, 77.5946, now_iso()),
            )


def create_notification(db, category: str, severity: str, title: str, message: str, alert_id: str | None = None):
    db.execute(
        """
        INSERT INTO notifications (created_at, category, severity, title, message, is_read, alert_id)
        VALUES (?, ?, ?, ?, ?, 0, ?)
        """,
        (now_iso(), category, severity, title, message, alert_id),
    )


def create_agricultural_alert(
    db,
    *,
    alert_type: str,
    severity: str,
    title: str,
    message: str,
    corrective_action: str,
    field_name: str | None = None,
    crop: str | None = None,
    user_id: str | None = None,
    target_phone: str | None = None,
    applied_water_liters: float | None = None,
    recommended_water_liters: float | None = None,
    excess_water_liters: float | None = None,
    excess_percentage: float | None = None,
    dedup_key: str | None = None,
    push_body: str | None = None,
    metadata: dict | None = None,
    send_sms: bool = True,
    send_push: bool = True,
) -> dict:
    """
    Create a structured agricultural alert, prevent duplicate unresolved alerts
    for the same dedup_key, mirror into notifications, and dispatch SMS alert.
    """
    if dedup_key:
        existing = db.execute(
            "SELECT * FROM agricultural_alerts WHERE dedup_key = ? AND status != 'resolved' ORDER BY created_at DESC LIMIT 1",
            (dedup_key,),
        ).fetchone()
        if existing:
            return {
                "alert": dict(existing),
                "duplicate_suppressed": True,
            }

    alert_id = str(uuid.uuid4())
    created_at = now_iso()
    meta_json = json.dumps(metadata or {})

    db.execute(
        """
        INSERT INTO agricultural_alerts (
            alert_id, created_at, user_id, alert_type, severity,
            title, message, field_name, crop,
            applied_water_liters, recommended_water_liters,
            excess_water_liters, excess_percentage,
            corrective_action, dedup_key, status, metadata_json
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unread', ?)
        """,
        (
            alert_id,
            created_at,
            user_id,
            alert_type,
            severity,
            title,
            message,
            field_name,
            crop,
            applied_water_liters,
            recommended_water_liters,
            excess_water_liters,
            excess_percentage,
            corrective_action,
            dedup_key,
            meta_json,
        ),
    )

    category_map = {
        "over_irrigation": "water",
        "low_soil_moisture": "water",
        "high_soil_moisture": "water",
        "fertilizer_overuse": "soil",
        "crop_disease": "stress",
        "pest_attack": "stress",
        "weather_warning": "weather",
    }
    create_notification(
        db,
        category_map.get(alert_type, "water"),
        severity,
        title,
        message,
        alert_id=alert_id,
    )

    alert_dict = {
        "alert_id": alert_id,
        "created_at": created_at,
        "user_id": user_id,
        "alert_type": alert_type,
        "severity": severity,
        "title": title,
        "message": message,
        "push_body": push_body or message,
        "field_name": field_name,
        "crop": crop,
        "applied_water_liters": applied_water_liters,
        "recommended_water_liters": recommended_water_liters,
        "excess_water_liters": excess_water_liters,
        "excess_percentage": excess_percentage,
        "corrective_action": corrective_action,
        "dedup_key": dedup_key,
        "status": "unread",
    }

    return {
        "alert": alert_dict,
        "duplicate_suppressed": False,
    }


# ---------------- CROP GUIDANCE ----------------

def load_guidance():
    try:
        with open(GUIDANCE_FILE, "r", encoding="utf-8") as file:
            return json.load(file)
    except (OSError, json.JSONDecodeError):
        return {}


def save_guidance(data: dict):
    with open(GUIDANCE_FILE, "w", encoding="utf-8") as file:
        json.dump(data, file, indent=2)


def valid_range(config):
    if not isinstance(config, dict):
        return False

    low = config.get("min")
    high = config.get("max")

    if low is None or high is None:
        return False

    try:
        low = float(low)
        high = float(high)
        return math.isfinite(low) and math.isfinite(high) and low <= high
    except (TypeError, ValueError):
        return False


def classify_value(value, config):
    if not valid_range(config):
        return {
            "status": "Not configured",
            "message": "Crop-specific reference range has not been configured.",
            "unit": config.get("unit", "") if isinstance(config, dict) else ""
        }

    low = float(config["min"])
    high = float(config["max"])
    unit = config.get("unit", "")

    if value < low:
        status = "Low"
        message = f"Below the configured range ({low}–{high} {unit})."
    elif value > high:
        status = "High"
        message = f"Above the configured range ({low}–{high} {unit})."
    else:
        status = "Within range"
        message = f"Within the configured range ({low}–{high} {unit})."

    return {
        "status": status,
        "message": message,
        "min": low,
        "max": high,
        "unit": unit
    }


# ---------------- WEATHER: OPEN-METEO ----------------

def get_weather(latitude, longitude):
    params = {
        "latitude": latitude,
        "longitude": longitude,
        "current": "temperature_2m,precipitation,relative_humidity_2m,wind_speed_10m,weather_code",
        "daily": (
            "precipitation_probability_max,precipitation_sum,"
            "temperature_2m_max,temperature_2m_min,et0_fao_evapotranspiration,wind_speed_10m_max"
        ),
        "forecast_days": 3,
        "timezone": "auto"
    }

    url = "https://api.open-meteo.com/v1/forecast?" + urlencode(params)

    try:
        with urlopen(url, timeout=12) as response:
            payload = json.loads(response.read().decode("utf-8"))

        current = payload.get("current", {})
        daily = payload.get("daily", {})

        def first_value(key):
            values = daily.get(key, [])
            return values[0] if values and values[0] is not None else None

        temperature = current.get("temperature_2m")
        humidity = current.get("relative_humidity_2m")
        wind_speed = current.get("wind_speed_10m")
        rain_probability = first_value("precipitation_probability_max")
        rainfall = first_value("precipitation_sum")
        maximum_temperature = first_value("temperature_2m_max")
        et0_today = first_value("et0_fao_evapotranspiration")

        warnings = []
        warning_codes = []

        if rain_probability is not None and rain_probability >= 60:
            warnings.append(
                "High forecast probability of precipitation. Check field drainage and local conditions."
            )
            warning_codes.append("high_rain_prob")

        if rainfall is not None and rainfall >= 10:
            warnings.append(
                "Meaningful rainfall is forecast. Review irrigation plans and avoid unnecessary watering."
            )
            warning_codes.append("meaningful_rain")

        if maximum_temperature is not None and maximum_temperature >= 35:
            warnings.append(
                "High daytime temperature is forecast. Monitor crop and soil moisture conditions."
            )
            warning_codes.append("high_max_temp")

        if not warnings:
            warnings.append(
                "No threshold-based weather warning was triggered by the available forecast."
            )
            warning_codes.append("none")

        dates = daily.get("time", [])
        rain_vals = daily.get("precipitation_sum", [])
        prob_vals = daily.get("precipitation_probability_max", [])
        max_vals = daily.get("temperature_2m_max", [])
        min_vals = daily.get("temperature_2m_min", [])
        et0_vals = daily.get("et0_fao_evapotranspiration", [])

        forecast_days = []
        for idx, date_str in enumerate(dates):
            forecast_days.append({
                "date": date_str,
                "rainfall": rain_vals[idx] if idx < len(rain_vals) else None,
                "probability": prob_vals[idx] if idx < len(prob_vals) else None,
                "max_temp": max_vals[idx] if idx < len(max_vals) else None,
                "min_temp": min_vals[idx] if idx < len(min_vals) else None,
                "et0": et0_vals[idx] if idx < len(et0_vals) else None,
            })

        return {
            "available": True,
            "provider": "Open-Meteo",
            "timezone": payload.get("timezone"),
            "temperature": temperature,
            "humidity": humidity,
            "wind_speed": wind_speed,
            "current_precipitation": current.get("precipitation"),
            "rain_probability": rain_probability,
            "expected_rainfall": rainfall,
            "maximum_temperature": maximum_temperature,
            "minimum_temperature": first_value("temperature_2m_min"),
            "et0_mm": et0_today,
            "forecast_dates": dates,
            "forecast_rainfall": rain_vals,
            "forecast_rain_probability": prob_vals,
            "forecast_max_temperature": max_vals,
            "forecast_min_temperature": min_vals,
            "forecast_et0": et0_vals,
            "forecast_days": forecast_days,
            "warnings": warnings,
            "warning_codes": warning_codes,
            "status_code": "live",
            "status": "Live forecast received from Open-Meteo."
        }

    except (HTTPError, URLError, TimeoutError, OSError, ValueError, KeyError):
        return {
            "available": False,
            "provider": "Open-Meteo",
            "temperature": None,
            "humidity": None,
            "wind_speed": None,
            "rain_probability": None,
            "expected_rainfall": None,
            "maximum_temperature": None,
            "minimum_temperature": None,
            "et0_mm": None,
            "forecast_dates": [],
            "forecast_rainfall": [],
            "forecast_rain_probability": [],
            "forecast_max_temperature": [],
            "forecast_min_temperature": [],
            "forecast_et0": [],
            "forecast_days": [],
            "warnings": [
                "Weather forecast could not be retrieved. Check internet connectivity and coordinates."
            ],
            "warning_codes": ["unavailable"],
            "status_code": "unavailable",
            "status": "Live weather temporarily unavailable."
        }


# ---------------- IRRIGATION & WATER CALCULATIONS ----------------

def calculate_irrigation_plan(crop: str, area_acres: float, irrigation_method: str, soil_moisture: float | None, weather: dict | None):
    profile = CROP_WATER_PROFILES.get(crop, CROP_WATER_PROFILES["Maize"])
    efficiency = ALLOWED_IRRIGATION_METHODS.get(irrigation_method, 0.75)

    live_et0 = weather.get("et0_mm") if (weather and weather.get("available")) else None
    et0_mm = float(live_et0) if live_et0 is not None else FALLBACK_REFERENCE_ET0_MM
    et0_source = "Open-Meteo FAO ET0 (live)" if live_et0 is not None else f"Screening reference ({FALLBACK_REFERENCE_ET0_MM} mm/day)"

    rain_mm = float(weather.get("expected_rainfall") or 0.0) if (weather and weather.get("available")) else 0.0
    rain_prob = float(weather.get("rain_probability") or 0.0) if (weather and weather.get("available")) else 0.0

    crop_etc_mm = round(et0_mm * profile["kc"], 2)
    effective_rain_mm = round(rain_mm * 0.75, 2) if rain_prob >= 50 or rain_mm >= 5 else 0.0
    net_need_mm = max(0.0, round(crop_etc_mm - effective_rain_mm, 2))

    # 1 mm depth over 1 m^2 = 1 liter
    area_m2 = area_acres * SQ_METERS_PER_ACRE
    recommended_liters = round((net_need_mm * area_m2) / efficiency, 1)
    flood_baseline_liters = round((crop_etc_mm * area_m2) / ALLOWED_IRRIGATION_METHODS["Flood / Furrow"], 1)

    # Adjust schedule decision for current soil moisture
    target_min = profile["target_moisture_min"]
    target_max = profile["target_moisture_max"]

    if soil_moisture is not None and soil_moisture > target_max:
        schedule_action = "skip_over_saturated"
        schedule_summary = (
            f"Skip irrigation for {crop}. Current moisture ({soil_moisture}%) is above the {target_max}% upper band; check drainage."
        )
        recommended_liters = 0.0
    elif rain_prob >= 60 or rain_mm >= 10:
        schedule_action = "hold_for_rain"
        schedule_summary = (
            f"Delay irrigation and monitor rainfall ({rain_prob}% probability, {rain_mm} mm forecast)."
        )
        recommended_liters = 0.0
    elif soil_moisture is not None and soil_moisture < target_min:
        schedule_action = "irrigate_now"
        schedule_summary = (
            f"Irrigate {crop} using {irrigation_method}: moisture ({soil_moisture}%) is below {target_min}% target. Estimated daily gross need: {recommended_liters:,.0f} L for {area_acres} acre(s)."
        )
    else:
        schedule_action = "monitor_schedule"
        schedule_summary = (
            f"Maintain light scheduled monitoring for {crop}. Estimated daily crop water replacement: {recommended_liters:,.0f} L ({irrigation_method})."
        )

    return {
        "crop": crop,
        "area_acres": area_acres,
        "irrigation_method": irrigation_method,
        "efficiency": efficiency,
        "kc": profile["kc"],
        "crop_note": profile["note"],
        "target_moisture_range": [target_min, target_max],
        "et0_mm": et0_mm,
        "et0_source": et0_source,
        "crop_etc_mm": crop_etc_mm,
        "effective_rain_mm": effective_rain_mm,
        "net_need_mm": net_need_mm,
        "recommended_liters": recommended_liters,
        "flood_baseline_liters": flood_baseline_liters,
        "schedule_action": schedule_action,
        "schedule_summary": schedule_summary,
    }


def build_fertilizer_guidance(data: dict, soil: dict, weather: dict) -> dict:
    crop = data["crop"]
    ph = data["ph"]
    n_val, p_val, k_val = data["nitrogen"], data["phosphorus"], data["potassium"]
    guidance_notes = []

    if ph < 5.5:
        guidance_notes.append(
            f"Acidic soil (pH {ph}) can reduce Phosphorus and Calcium availability; consider agricultural lime verification with a soil lab."
        )
    elif ph > 7.5:
        guidance_notes.append(
            f"Alkaline soil (pH {ph}) can limit Phosphorus, Zinc, and Iron uptake; organic compost/gypsum assessment is advised."
        )
    else:
        guidance_notes.append(
            f"Soil pH ({ph}) is near-neutral, supporting balanced root uptake of applied nutrients."
        )

    if crop == "Groundnut":
        guidance_notes.append(
            "Groundnut is a legume that fixes atmospheric nitrogen; avoid excess synthetic N which promotes leafy growth over pod filling."
        )
    elif crop in ("Paddy", "Maize"):
        guidance_notes.append(
            f"{crop} benefits from split nitrogen application (basal + active vegetative stage) rather than a single heavy dose."
        )

    if weather.get("available") and ((weather.get("rain_probability") or 0) >= 60 or (weather.get("expected_rainfall") or 0) >= 10):
        guidance_notes.append(
            "Heavy rain is forecast—delay top-dressing fertilizer to prevent surface runoff and nitrogen leaching."
        )

    unconfigured = soil["configured_nutrient_count"] == 0
    if unconfigured:
        guidance_notes.append(
            f"Entered NPK ({n_val} / {p_val} / {k_val}) recorded. Configure local Soil Health Card min/max ranges in crop_guidance.json for exact threshold dosing."
        )
    else:
        entered_map = {"nitrogen": n_val, "phosphorus": p_val, "potassium": k_val}
        low_tips = {
            "nitrogen": "Apply split nitrogen top-dressing (urea/compost) during active vegetative growth.",
            "phosphorus": "Apply basal phosphatic fertilizer (DAP/SSP) or bone meal near the root zone.",
            "potassium": "Supplement with Muriate of Potash (MOP) or wood ash/compost for stalk and grain strength.",
        }
        balanced = True
        for key in ("nitrogen", "phosphorus", "potassium"):
            info = soil["nutrients"].get(key, {})
            st = info.get("status")
            unit = info.get("unit", "")
            rng = f"{info.get('min')}–{info.get('max')} {unit}".strip()
            val = entered_map[key]
            if st == "Low":
                balanced = False
                guidance_notes.append(f"Low {key.title()} ({val} {unit} vs {rng} for {crop}): {low_tips[key]}")
            elif st == "High":
                balanced = False
                guidance_notes.append(
                    f"High {key.title()} ({val} {unit} vs {rng} for {crop}): Skip extra {key} fertilizer to prevent runoff and root burn."
                )
        if balanced:
            guidance_notes.append(
                f"Entered N ({n_val}), P ({p_val}), and K ({k_val}) are all within {crop}'s configured reference range; maintain standard maintenance dosing."
            )

    return {
        "configured_thresholds": not unconfigured,
        "notes": guidance_notes,
        "entered_npk": {"N": n_val, "P": p_val, "K": k_val},
    }


# ---------------- FARM ANALYSIS ----------------

def analyze_soil(data, guidance):
    crop = data["crop"]
    crop_config = guidance.get(crop, {})
    ph_value = data["ph"]

    ph_config = crop_config.get("ph", {})
    ph_result = classify_value(ph_value, ph_config)

    if ph_value < 5.5:
        ph_condition = "Acidic"
    elif ph_value <= 7.5:
        ph_condition = "Near-neutral"
    else:
        ph_condition = "Alkaline"

    nutrients = {}
    for key in ("nitrogen", "phosphorus", "potassium"):
        nutrient_config = crop_config.get("npk", {}).get(key, {})
        nutrients[key] = classify_value(data[key], nutrient_config)

    configured_count = sum(
        1 for item in nutrients.values()
        if item["status"] != "Not configured"
    )

    soil_message = (
        f"Soil pH is {ph_condition} ({ph_value}). "
        f"Crop-specific pH comparison: {ph_result['status']}."
    )

    if ph_result["status"] == "Not configured":
        soil_message += " Configure the crop pH range in crop_guidance.json for a crop-specific comparison."

    return {
        "ph_value": ph_value,
        "ph_condition": ph_condition,
        "ph_guidance": ph_result,
        "message": soil_message,
        "nutrients": nutrients,
        "nutrient_guidance_source": crop_config.get("source", "Not configured"),
        "configured_nutrient_count": configured_count
    }


def build_recommendations(data, soil, weather, fertilizer=None, irrigation_plan=None):
    moisture = data["moisture"]

    if moisture < 30:
        moisture_band = "low"
        irrigation = {
            "code": "moisture_low",
            "message": "Entered soil moisture is low. Check root-zone moisture before deciding whether irrigation is needed.",
            "reason": "Rule-based screening: the entered moisture value is below 30%."
        }
    elif moisture > 75:
        moisture_band = "high"
        irrigation = {
            "code": "moisture_high",
            "message": "Entered soil moisture is high. Check drainage and avoid unnecessary irrigation.",
            "reason": "Rule-based screening: the entered moisture value is above 75%."
        }
    else:
        moisture_band = "normal"
        irrigation = {
            "code": "moisture_ok",
            "message": "Entered soil moisture is within the prototype screening band. Continue monitoring.",
            "reason": "Rule-based screening: the entered value is between 30% and 75%."
        }

    if weather.get("available"):
        weather_warning = {
            "code": "weather_live",
            "warning_codes": weather.get("warning_codes", ["none"]),
            "message": " ".join(weather["warnings"]),
            "reason": "Rule-based check on the current Open-Meteo forecast for the supplied coordinates."
        }
    else:
        weather_warning = {
            "code": "weather_unavailable",
            "warning_codes": weather.get("warning_codes", ["unavailable"]),
            "message": "Live weather is unavailable. Do not use this analysis as a weather forecast.",
            "reason": weather.get("status", "Weather data unavailable.")
        }

    nutrient_messages = [
        f"{name.title()}: {result['status']} — {result['message']}"
        for name, result in soil["nutrients"].items()
    ]
    if fertilizer and fertilizer.get("notes"):
        nutrient_messages.append(fertilizer["notes"][0])

    nutrient_recommendation = {
        "code": "nutrients_rule",
        "message": " ".join(nutrient_messages),
        "reason": "Rule-based comparison against configured crop guidance and soil pH chemistry. No unverified kg/ha doses are invented."
    }

    schedule_msg = irrigation_plan["schedule_summary"] if irrigation_plan else "Configure field area and irrigation method in Water Management for daily liter estimates."

    return {
        "irrigation": irrigation,
        "moisture_band": moisture_band,
        "soil": {
            "code": "soil_rule",
            "message": soil["message"],
            "reason": "pH is classified descriptively and compared with crop guidance only when configured."
        },
        "nutrients": nutrient_recommendation,
        "weather_warning": weather_warning,
        "water_schedule": {
            "code": "water_schedule",
            "message": schedule_msg,
            "reason": "Calculated using FAO-56 crop coefficient (Kc), irrigation efficiency, and Open-Meteo ET0/rainfall."
        }
    }


def build_english_recommendations(data, soil, weather, recommendations):
    return [
        f"Selected crop: {data['crop']}.",
        recommendations["irrigation"]["message"],
        soil["message"],
        recommendations["nutrients"]["message"],
        recommendations["weather_warning"]["message"],
        recommendations["water_schedule"]["message"],
    ]


def build_kannada_recommendations(data, soil, weather):
    moisture = data["moisture"]

    if moisture < 30:
        irrigation_kn = (
            "ಮಣ್ಣಿನ ತೇವಾಂಶ ಕಡಿಮೆಯಾಗಿದೆ. ನೀರಾವರಿ ನಿರ್ಧಾರ ಮಾಡುವ ಮೊದಲು "
            "ಬೇರುಗಳಿರುವ ಮಣ್ಣಿನ ಪದರದ ತೇವಾಂಶವನ್ನು ಪರಿಶೀಲಿಸಿ."
        )
    elif moisture > 75:
        irrigation_kn = (
            "ಮಣ್ಣಿನ ತೇವಾಂಶ ಹೆಚ್ಚಾಗಿದೆ. ನೀರು ಹೊರಹೋಗುವ ವ್ಯವಸ್ಥೆಯನ್ನು ಪರಿಶೀಲಿಸಿ; "
            "ಅಗತ್ಯವಿಲ್ಲದ ನೀರಾವರಿಯನ್ನು ತಪ್ಪಿಸಿ."
        )
    else:
        irrigation_kn = (
            "ಮಣ್ಣಿನ ತೇವಾಂಶ ಪ್ರಾಥಮಿಕ ಪರಿಶೀಲನಾ ಮಿತಿಯಲ್ಲಿದೆ. "
            "ನಿಯಮಿತವಾಗಿ ಗಮನಿಸಿ."
        )

    soil_kn = {
        "Acidic": "ಮಣ್ಣಿನ ಪಿಹೆಚ್ ಆಮ್ಲೀಯವಾಗಿದೆ.",
        "Near-neutral": "ಮಣ್ಣಿನ ಪಿಹೆಚ್ ಸಮೀಪ ತಟಸ್ಥವಾಗಿದೆ.",
        "Alkaline": "ಮಣ್ಣಿನ ಪಿಹೆಚ್ ಕ್ಷಾರೀಯವಾಗಿದೆ."
    }[soil["ph_condition"]]

    labels = {"nitrogen": "ಸಾರಜನಕ", "phosphorus": "ರಂಜಕ", "potassium": "ಪೊಟ್ಯಾಸಿಯಂ"}
    statuses = {
        "Low": "ಕಡಿಮೆ",
        "High": "ಹೆಚ್ಚು",
        "Within range": "ನಿಗದಿತ ಮಿತಿಯೊಳಗೆ",
        "Not configured": "ಬೆಳೆ ಮಾರ್ಗಸೂಚಿ ಇನ್ನೂ ಹೊಂದಿಸಲಾಗಿಲ್ಲ"
    }
    nutrient_kn = [f"{labels[key]}: {statuses[result['status']]}" for key, result in soil["nutrients"].items()]

    if weather.get("available"):
        weather_kn = "ಹವಾಮಾನ ಮುನ್ಸೂಚನೆ ಲಭ್ಯವಿದೆ. ಮಳೆ ಮತ್ತು ತಾಪಮಾನದ ಮಾಹಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಿ ಕೃಷಿ ನಿರ್ಧಾರ ಕೈಗೊಳ್ಳಿ."
    else:
        weather_kn = "ಪ್ರಸ್ತುತ ಹವಾಮಾನ ಮಾಹಿತಿ ಲಭ್ಯವಿಲ್ಲ."

    return [
        f"ನಿಮ್ಮ ಬೆಳೆ {data['crop']}.",
        irrigation_kn,
        soil_kn,
        " ".join(nutrient_kn),
        weather_kn,
        "ಬೆಳೆ ಎಲೆ ಒತ್ತಡ ತಪಾಸಣೆಗಾಗಿ ಎಲೆ ಚಿತ್ರವನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.",
    ]


def build_hindi_recommendations(data, soil, weather):
    moisture = data["moisture"]

    if moisture < 30:
        irrigation_hi = (
            "मिट्टी में नमी कम है। सिंचाई का निर्णय लेने से पहले "
            "जड़ क्षेत्र की मिट्टी की नमी जाँचें।"
        )
    elif moisture > 75:
        irrigation_hi = (
            "मिट्टी में नमी अधिक है। जल निकासी की जाँच करें और "
            "अनावश्यक सिंचाई से बचें।"
        )
    else:
        irrigation_hi = (
            "मिट्टी की नमी प्रारंभिक जाँच सीमा में है। "
            "नियमित रूप से निगरानी करें।"
        )

    soil_hi = {
        "Acidic": "मिट्टी का pH अम्लीय है।",
        "Near-neutral": "मिट्टी का pH लगभग तटस्थ है।",
        "Alkaline": "मिट्टी का pH क्षारीय है।"
    }[soil["ph_condition"]]

    nutrient_labels = {"nitrogen": "नाइट्रोजन", "phosphorus": "फॉस्फोरस", "potassium": "पोटैशियम"}
    status_labels = {
        "Low": "कम",
        "High": "अधिक",
        "Within range": "निर्धारित सीमा में",
        "Not configured": "फसल संबंधी मार्गदर्शन उपलब्ध नहीं है"
    }
    nutrient_lines = [
        f"{nutrient_labels[key]}: {status_labels[result['status']]}"
        for key, result in soil["nutrients"].items()
    ]

    if weather.get("available"):
        weather_hi = "स्थानीय मौसम पूर्वानुमान उपलब्ध है। खेती के निर्णय लेने से पहले बारिश और तापमान की जानकारी देखें।"
    else:
        weather_hi = "इस समय मौसम की जानकारी उपलब्ध नहीं है।"

    return [
        f"आपकी चुनी गई फसल {data['crop']} है।",
        irrigation_hi,
        soil_hi,
        "। ".join(nutrient_lines),
        weather_hi,
        "फसल तनाव जांच के लिए पत्ती की तस्वीर अपलोड करें।",
    ]


# ---------------- VALIDATION ----------------

def parse_number(data, field):
    try:
        value = float(data[field])
        if not math.isfinite(value):
            raise ValueError()
        return value
    except (KeyError, TypeError, ValueError):
        raise ValueError(f"{field} must be a valid finite number.")


def validate_payload(data):
    if not isinstance(data, dict):
        raise ValueError("Send a valid JSON object.")

    if data.get("crop") not in ALLOWED_CROPS:
        raise ValueError("Please select a supported crop.")

    result = {
        "crop": data["crop"],
        "moisture": parse_number(data, "moisture"),
        "ph": parse_number(data, "ph"),
        "nitrogen": parse_number(data, "nitrogen"),
        "phosphorus": parse_number(data, "phosphorus"),
        "potassium": parse_number(data, "potassium"),
        "field_name": str(data.get("field_name") or "Main Field").strip()[:80] or "Main Field",
        "data_source": "simulated" if data.get("data_source") == "simulated" else "manual",
    }

    if not 0 <= result["moisture"] <= 100:
        raise ValueError("Moisture must be between 0 and 100.")

    if not 0 <= result["ph"] <= 14:
        raise ValueError("pH must be between 0 and 14.")

    for key in ("nitrogen", "phosphorus", "potassium"):
        if result[key] < 0:
            raise ValueError(f"{key} cannot be negative.")

    for key, low, high in (("latitude", -90, 90), ("longitude", -180, 180)):
        raw = data.get(key)
        if raw not in (None, ""):
            try:
                value = float(raw)
            except (TypeError, ValueError):
                raise ValueError(f"{key} must be a valid number.")
            if not math.isfinite(value) or not low <= value <= high:
                raise ValueError(f"{key} is outside its valid range.")
            result[key] = value
        else:
            result[key] = None

    if (result["latitude"] is None) != (result["longitude"] is None):
        raise ValueError("Enter both latitude and longitude for weather.")

    return result


# ---------------- ROUTES: CORE & AUTH ----------------

@app.route("/")
def home():
    return render_template("index.html")


@app.route("/api/health")
def health():
    ml_info = get_ml_model_info()
    return jsonify({
        "status": "running",
        "application": "FarmPulse AI",
        "leaf_model_backend": LEAF_MODEL_BACKEND,
        "crop_ml_ready": bool(ml_info.get("ready")),
        "crop_ml_test_accuracy_pct": round(ml_info["test_accuracy"] * 100.0, 2) if ml_info.get("ready") else None,
    })


@app.route("/api/ml/info", methods=["GET"])
def ml_info_api():
    return jsonify(get_ml_model_info())


@app.route("/api/ml/predict", methods=["POST"])
def ml_predict_api():
    data = request.get_json(silent=True) or {}
    try:
        nitrogen = parse_number(data, "nitrogen")
        phosphorus = parse_number(data, "phosphorus")
        potassium = parse_number(data, "potassium")
        temperature = parse_number(data, "temperature")
        humidity = parse_number(data, "humidity")
        ph = parse_number(data, "ph")
        rainfall = parse_number(data, "rainfall")
    except ValueError as err:
        return jsonify({"error": str(err)}), 400

    if not 0 <= ph <= 14:
        return jsonify({"error": "pH must be between 0 and 14."}), 400
    if not 0 <= humidity <= 100:
        return jsonify({"error": "Humidity must be between 0 and 100%."}), 400
    if rainfall < 0 or nitrogen < 0 or phosphorus < 0 or potassium < 0:
        return jsonify({"error": "NPK and rainfall cannot be negative."}), 400

    selected_crop = data.get("selected_crop") if data.get("selected_crop") in ALLOWED_CROPS else None
    result = predict_crop_suitability(
        nitrogen=nitrogen,
        phosphorus=phosphorus,
        potassium=potassium,
        temperature=temperature,
        humidity=humidity,
        ph=ph,
        rainfall=rainfall,
        selected_crop=selected_crop,
    )
    if not result.get("ready"):
        return jsonify(result), 503
    return jsonify(result)


@app.route("/api/auth/register", methods=["POST"])
def auth_register():
    data = request.get_json(silent=True) or {}
    username = str(data.get("username") or "").strip().lower()
    full_name = str(data.get("full_name") or "").strip()
    password = str(data.get("password") or "")
    phone_raw = str(data.get("phone_number") or "").strip()
    role = data.get("role") if data.get("role") in ("farmer", "agronomist") else "farmer"
    preferred_lang = data.get("preferred_lang") if data.get("preferred_lang") in ("en", "kn", "hi") else "en"

    if len(username) < 3 or len(username) > 40 or not username.replace("_", "").isalnum():
        return jsonify({"error": "Username must be 3–40 alphanumeric/underscore characters."}), 400
    if not full_name or len(full_name) > 80:
        return jsonify({"error": "Full name is required (max 80 chars)."}), 400
    if len(password) < 6:
        return jsonify({"error": "Password must be at least 6 characters."}), 400
    phone_number = None
    if phone_raw:
        try:
            phone_number = normalize_phone_number(phone_raw)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400

    user_id = str(uuid.uuid4())
    pw_hash = generate_password_hash(password)

    try:
        with get_db() as db:
            db.execute(
                """
                INSERT INTO users (user_id, username, full_name, phone_number, role, password_hash, preferred_lang, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (user_id, username, full_name, phone_number, role, pw_hash, preferred_lang, now_iso()),
            )
    except sqlite3.IntegrityError:
        return jsonify({"error": "Username is already registered."}), 409

    session["user_id"] = user_id
    session["username"] = username
    session["full_name"] = full_name
    session["phone_number"] = phone_number
    session["role"] = role

    return jsonify({
        "authenticated": True,
        "user": {
            "user_id": user_id,
            "username": username,
            "full_name": full_name,
            "phone_number": phone_number,
            "phone_preview": mask_phone(phone_number),
            "role": role,
        },
    }), 201


@app.route("/api/auth/login", methods=["POST"])
def auth_login():
    data = request.get_json(silent=True) or {}
    username = str(data.get("username") or "").strip().lower()
    password = str(data.get("password") or "")
    phone_raw = str(data.get("phone_number") or "").strip()

    with get_db() as db:
        user = db.execute(
            "SELECT user_id, username, full_name, phone_number, role, password_hash FROM users WHERE username = ?",
            (username,),
        ).fetchone()

        if not user or not check_password_hash(user["password_hash"], password):
            return jsonify({"error": "Invalid username or password."}), 401

        effective_phone = user["phone_number"]
        if phone_raw:
            try:
                effective_phone = normalize_phone_number(phone_raw)
            except ValueError as exc:
                return jsonify({"error": str(exc)}), 400
            db.execute(
                "UPDATE users SET phone_number = ? WHERE user_id = ?",
                (effective_phone, user["user_id"]),
            )

    session["user_id"] = user["user_id"]
    session["username"] = user["username"]
    session["full_name"] = user["full_name"]
    session["phone_number"] = effective_phone
    session["role"] = user["role"]

    return jsonify({
        "authenticated": True,
        "user": {
            "user_id": user["user_id"],
            "username": user["username"],
            "full_name": user["full_name"],
            "phone_number": effective_phone,
            "phone_preview": mask_phone(effective_phone),
            "role": user["role"],
        },
    })


@app.route("/api/auth/logout", methods=["POST"])
def auth_logout():
    session.clear()
    return jsonify({"authenticated": False})


@app.route("/api/auth/me", methods=["GET"])
def auth_me():
    if "user_id" not in session:
        return jsonify({"authenticated": False, "user": None})
    phone_number = session.get("phone_number")
    if not phone_number:
        with get_db() as db:
            row = db.execute("SELECT phone_number FROM users WHERE user_id = ?", (session["user_id"],)).fetchone()
            if row and row["phone_number"]:
                phone_number = row["phone_number"]
                session["phone_number"] = phone_number
    return jsonify({
        "authenticated": True,
        "user": {
            "user_id": session["user_id"],
            "username": session.get("username"),
            "full_name": session.get("full_name"),
            "phone_number": phone_number,
            "phone_preview": mask_phone(phone_number),
            "role": session.get("role", "farmer"),
        },
    })


# ---------------- ROUTES: GUIDANCE & WEATHER ----------------

@app.route("/api/guidance", methods=["GET", "POST"])
def guidance_api():
    if request.method == "GET":
        return jsonify(load_guidance())

    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Invalid JSON payload."}), 400

    crop = payload.get("crop")
    if crop not in ALLOWED_CROPS:
        return jsonify({"error": "Unsupported crop."}), 400

    guidance = load_guidance()
    crop_entry = guidance.get(crop, {"ph": {}, "npk": {}, "source": ""})

    try:
        for field, target in (
            ("ph", crop_entry.setdefault("ph", {})),
            ("nitrogen", crop_entry.setdefault("npk", {}).setdefault("nitrogen", {})),
            ("phosphorus", crop_entry.setdefault("npk", {}).setdefault("phosphorus", {})),
            ("potassium", crop_entry.setdefault("npk", {}).setdefault("potassium", {})),
        ):
            cfg = payload.get(field)
            if isinstance(cfg, dict) and cfg.get("min") is not None and cfg.get("max") is not None:
                lo = float(cfg["min"])
                hi = float(cfg["max"])
                if not (math.isfinite(lo) and math.isfinite(hi) and lo <= hi):
                    raise ValueError(f"Invalid min/max range for {field}.")
                target["min"] = lo
                target["max"] = hi
                if field != "ph":
                    target["unit"] = str(cfg.get("unit") or target.get("unit") or "kg/ha")
    except (TypeError, ValueError) as err:
        return jsonify({"error": str(err)}), 400

    source = str(payload.get("source") or "").strip()
    if source:
        crop_entry["source"] = source[:200]

    guidance[crop] = crop_entry
    save_guidance(guidance)
    return jsonify({"success": True, "crop": crop, "guidance": crop_entry})


def build_weather_trends(weather):
    rainfall_trends = []
    if weather.get("available"):
        dates = weather.get("forecast_dates", [])
        rain_values = weather.get("forecast_rainfall", [])
        probability_values = weather.get("forecast_rain_probability", [])
        max_temps = weather.get("forecast_max_temperature", [])
        min_temps = weather.get("forecast_min_temperature", [])
        et0_vals = weather.get("forecast_et0", [])
        for index, date in enumerate(dates):
            rainfall_trends.append({
                "date": date,
                "rainfall": rain_values[index] if index < len(rain_values) else None,
                "probability": probability_values[index] if index < len(probability_values) else None,
                "max_temp": max_temps[index] if index < len(max_temps) else None,
                "min_temp": min_temps[index] if index < len(min_temps) else None,
                "et0": et0_vals[index] if index < len(et0_vals) else None,
            })
    return rainfall_trends


@app.route("/api/weather")
def weather_api():
    try:
        latitude = float(request.args.get("latitude", ""))
        longitude = float(request.args.get("longitude", ""))
        if not math.isfinite(latitude) or not math.isfinite(longitude):
            raise ValueError()
        if not -90 <= latitude <= 90 or not -180 <= longitude <= 180:
            raise ValueError()
    except (TypeError, ValueError):
        return jsonify({"error": "Valid latitude and longitude are required."}), 400

    result = get_weather(latitude, longitude)
    result["weather_trends"] = build_weather_trends(result)
    return jsonify(result)


# ---------------- ROUTES: SOIL & FARM ANALYSIS ----------------

@app.route("/api/analyze", methods=["POST"])
def analyze():
    try:
        data = validate_payload(request.get_json(silent=True))
    except ValueError as error:
        return jsonify({"error": str(error)}), 400

    guidance = load_guidance()
    soil = analyze_soil(data, guidance)

    if data["latitude"] is not None:
        weather = get_weather(data["latitude"], data["longitude"])
    else:
        weather = {
            "available": False,
            "provider": "Open-Meteo",
            "status_code": "no_coordinates",
            "status": "Enter both coordinates to retrieve a local forecast.",
            "temperature": None,
            "rain_probability": None,
            "expected_rainfall": None,
            "maximum_temperature": None,
            "minimum_temperature": None,
            "et0_mm": None,
            "forecast_days": [],
            "warning_codes": ["no_coordinates"],
            "warnings": ["Weather forecast not requested because coordinates were not supplied."]
        }

    # Fetch field metadata if matching field_name exists
    area_acres = 1.0
    irrigation_method = "Drip"
    with get_db() as db:
        field_row = db.execute(
            "SELECT area_acres, irrigation_method FROM fields WHERE name = ? LIMIT 1",
            (data["field_name"],),
        ).fetchone()
        if field_row:
            area_acres = float(field_row["area_acres"])
            irrigation_method = field_row["irrigation_method"]

    irrigation_plan = calculate_irrigation_plan(
        data["crop"], area_acres, irrigation_method, data["moisture"], weather
    )
    fertilizer = build_fertilizer_guidance(data, soil, weather)
    recommendations = build_recommendations(data, soil, weather, fertilizer, irrigation_plan)

    analysis_id = str(uuid.uuid4())
    created_at = now_iso()
    health_status = f"Leaf CV ready ({LEAF_MODEL_BACKEND})"
    health_score = -1

    with get_db() as db:
        db.execute(
            """
            INSERT INTO analyses (
                analysis_id, created_at, crop, moisture, ph,
                nitrogen, phosphorus, potassium, latitude,
                longitude, weather_json, health_score, health_status,
                field_name, data_source, user_id
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                analysis_id,
                created_at,
                data["crop"],
                data["moisture"],
                data["ph"],
                data["nitrogen"],
                data["phosphorus"],
                data["potassium"],
                data["latitude"],
                data["longitude"],
                json.dumps(weather),
                health_score,
                health_status,
                data["field_name"],
                data["data_source"],
                session.get("user_id"),
            ),
        )

        generated_alerts = []
        profile = CROP_WATER_PROFILES.get(data["crop"], CROP_WATER_PROFILES["Maize"])
        user_id = session.get("user_id")

        if data["moisture"] < profile["target_moisture_min"]:
            res_alert = create_agricultural_alert(
                db,
                alert_type="low_soil_moisture",
                severity="warning",
                title=f"💧 Low Soil Moisture ({data['field_name']})",
                message=f"Soil moisture ({data['moisture']}%) is below {profile['target_moisture_min']}% target for {data['crop']}.",
                corrective_action=f"Check root-zone moisture on {data['field_name']} and schedule irrigation ({irrigation_plan['recommended_liters']:,.0f} L estimated need) if rain is not forecast.",
                field_name=data["field_name"],
                crop=data["crop"],
                user_id=user_id,
                recommended_water_liters=irrigation_plan["recommended_liters"],
                dedup_key=f"low_moisture:{data['field_name']}:{data['crop']}:{round(data['moisture'])}",
            )
            generated_alerts.append(res_alert)
        elif data["moisture"] > profile["target_moisture_max"]:
            res_alert = create_agricultural_alert(
                db,
                alert_type="high_soil_moisture",
                severity="warning",
                title=f"⚠️ High Soil Moisture ({data['field_name']})",
                message=f"Soil moisture ({data['moisture']}%) exceeds {profile['target_moisture_max']}% target for {data['crop']}. Avoid irrigation.",
                corrective_action=f"Stop watering {data['field_name']}, verify field drainage channels, and wait until moisture drops back inside {profile['target_moisture_min']}–{profile['target_moisture_max']}%.",
                field_name=data["field_name"],
                crop=data["crop"],
                user_id=user_id,
                dedup_key=f"high_moisture:{data['field_name']}:{data['crop']}:{round(data['moisture'])}",
            )
            generated_alerts.append(res_alert)

        high_nutrients = [k for k, v in soil["nutrients"].items() if v.get("status") == "High"]
        if high_nutrients:
            joined = ", ".join(h.title() for h in high_nutrients)
            res_alert = create_agricultural_alert(
                db,
                alert_type="fertilizer_overuse",
                severity="warning",
                title=f"🧪 Fertilizer Overuse Risk ({data['field_name']})",
                message=f"{joined} exceeds configured crop guidance for {data['crop']}. Pause extra fertilizer application.",
                corrective_action=f"Withhold additional {joined} dosing on {data['field_name']} to prevent root burn, nutrient lockup, and runoff.",
                field_name=data["field_name"],
                crop=data["crop"],
                user_id=user_id,
                dedup_key=f"fertilizer_overuse:{data['field_name']}:{data['crop']}:{joined}",
            )
            generated_alerts.append(res_alert)

        if weather.get("available") and (
            (weather.get("rain_probability") or 0) >= 60
            or (weather.get("expected_rainfall") or 0) >= 10
            or (weather.get("maximum_temperature") or 0) >= 35
        ):
            res_alert = create_agricultural_alert(
                db,
                alert_type="weather_warning",
                severity="warning",
                title=f"🌦️ Weather Warning ({data['field_name']})",
                message=" ".join(weather["warnings"]),
                corrective_action="Adjust irrigation and fertilizer top-dressing schedules based on the 3-day Open-Meteo forecast.",
                field_name=data["field_name"],
                crop=data["crop"],
                user_id=user_id,
                dedup_key=f"weather:{data['field_name']}:{'|'.join(weather.get('warning_codes', []))}",
            )
            generated_alerts.append(res_alert)

        history_rows = db.execute(
            """
            SELECT created_at, moisture, ph
            FROM analyses
            ORDER BY created_at DESC
            LIMIT 10
            """
        ).fetchall()

    trends = [
        {
            "date": row["created_at"][:10],
            "timestamp": row["created_at"],
            "moisture": row["moisture"],
            "ph": row["ph"],
        }
        for row in reversed(history_rows)
    ]

    ml_prediction = {
        "ready": False,
        "requires_weather": True,
        "message": "Enter farm coordinates (for live Open-Meteo temperature & humidity) or use the ML Crop Suitability Predictor below.",
    }
    if weather.get("available") and weather.get("temperature") is not None and weather.get("humidity") is not None:
        raw_payload = request.get_json(silent=True) or {}
        if raw_payload.get("seasonal_rainfall") not in (None, ""):
            try:
                rain_mm = max(0.0, float(raw_payload["seasonal_rainfall"]))
                rain_src = "User-entered seasonal rainfall (mm)"
            except (TypeError, ValueError):
                rain_mm = float(sum(x for x in weather.get("forecast_rainfall", []) if x is not None))
                rain_src = "Open-Meteo 3-day cumulative rainfall proxy (mm)"
        else:
            rain_mm = float(sum(x for x in weather.get("forecast_rainfall", []) if x is not None))
            rain_src = "Open-Meteo 3-day cumulative rainfall (adjust seasonal rainfall in ML Predictor for seasonal crops)"

        ml_prediction = predict_crop_suitability(
            nitrogen=data["nitrogen"],
            phosphorus=data["phosphorus"],
            potassium=data["potassium"],
            temperature=float(weather["temperature"]),
            humidity=float(weather["humidity"]),
            ph=data["ph"],
            rainfall=rain_mm,
            selected_crop=data["crop"],
        )
        ml_prediction["rainfall_source"] = rain_src

    return jsonify({
        "analysis_id": analysis_id,
        "created_at": created_at,
        "crop": data["crop"],
        "field_name": data["field_name"],
        "data_source": data["data_source"],
        "input": data,
        "soil": soil,
        "fertilizer_guidance": fertilizer,
        "irrigation_plan": irrigation_plan,
        "weather": weather,
        "ml_crop_prediction": ml_prediction,
        "recommendations": recommendations,
        "english_recommendations": build_english_recommendations(data, soil, weather, recommendations),
        "kannada_recommendations": build_kannada_recommendations(data, soil, weather),
        "hindi_recommendations": build_hindi_recommendations(data, soil, weather),
        "trends": trends,
        "weather_trends": build_weather_trends(weather),
        "alerts_generated": [a["alert"] for a in generated_alerts],
    })


@app.route("/api/history", methods=["GET"])
def history():
    with get_db() as db:
        rows = db.execute(
            """
            SELECT analysis_id, created_at, crop, moisture, ph,
                   nitrogen, phosphorus, potassium, health_status,
                   field_name, data_source
            FROM analyses
            ORDER BY created_at DESC
            LIMIT 50
            """
        ).fetchall()

    return jsonify({"records": [dict(row) for row in rows]})


@app.route("/api/feedback", methods=["POST"])
def save_feedback():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON request."}), 400

    helpful = data.get("helpful")
    completed = data.get("completed")
    comments = str(data.get("comments") or "").strip()
    analysis_id = data.get("analysis_id")

    if helpful not in ("yes", "no"):
        return jsonify({"error": "Invalid helpful response."}), 400
    if completed not in ("yes", "no"):
        return jsonify({"error": "Invalid completion response."}), 400
    if len(comments) > 2000:
        return jsonify({"error": "Comments must be 2000 characters or fewer."}), 400

    with get_db() as db:
        if analysis_id:
            exists = db.execute("SELECT 1 FROM analyses WHERE analysis_id = ?", (analysis_id,)).fetchone()
            if not exists:
                return jsonify({"error": "Analysis record not found."}), 404
        else:
            latest = db.execute("SELECT analysis_id FROM analyses ORDER BY created_at DESC LIMIT 1").fetchone()
            analysis_id = latest["analysis_id"] if latest else None

        db.execute(
            """
            INSERT INTO feedback (analysis_id, created_at, helpful, completed, comments)
            VALUES (?, ?, ?, ?, ?)
            """,
            (analysis_id, now_iso(), helpful, completed, comments),
        )

    return jsonify({
        "success": True,
        "analysis_id": analysis_id,
        "message": "Feedback saved successfully.",
    })


# ---------------- ROUTES: FIELDS, WATER MANAGEMENT & SIMULATION ----------------

@app.route("/api/fields", methods=["GET", "POST"])
def fields_api():
    if request.method == "GET":
        with get_db() as db:
            rows = db.execute(
                "SELECT * FROM fields ORDER BY created_at DESC"
            ).fetchall()
        return jsonify({"fields": [dict(r) for r in rows]})

    data = request.get_json(silent=True) or {}
    name = str(data.get("name") or "").strip()[:80]
    crop = data.get("crop")
    soil_type = str(data.get("soil_type") or "Loam").strip()[:50] or "Loam"
    irrigation_method = data.get("irrigation_method")

    if not name:
        return jsonify({"error": "Field name is required."}), 400
    if crop not in ALLOWED_CROPS:
        return jsonify({"error": "Please select a supported crop."}), 400
    if irrigation_method not in ALLOWED_IRRIGATION_METHODS:
        return jsonify({"error": "Select Drip, Sprinkler, or Flood / Furrow."}), 400

    try:
        area_acres = float(data.get("area_acres"))
        if not math.isfinite(area_acres) or not 0.05 <= area_acres <= 5000:
            raise ValueError()
    except (TypeError, ValueError):
        return jsonify({"error": "Area must be between 0.05 and 5000 acres."}), 400

    lat = data.get("latitude")
    lon = data.get("longitude")
    try:
        lat_val = float(lat) if lat not in (None, "") else None
        lon_val = float(lon) if lon not in (None, "") else None
        if (lat_val is None) != (lon_val is None):
            return jsonify({"error": "Provide both latitude and longitude or leave both blank."}), 400
        if lat_val is not None and not (-90 <= lat_val <= 90 and -180 <= lon_val <= 180):
            return jsonify({"error": "Coordinates out of range."}), 400
    except (TypeError, ValueError):
        return jsonify({"error": "Invalid coordinate values."}), 400

    field_id = str(uuid.uuid4())
    created_at = now_iso()
    with get_db() as db:
        db.execute(
            """
            INSERT INTO fields (field_id, user_id, name, crop, area_acres, soil_type, irrigation_method, latitude, longitude, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (field_id, session.get("user_id"), name, crop, area_acres, soil_type, irrigation_method, lat_val, lon_val, created_at),
        )

    return jsonify({
        "field": {
            "field_id": field_id,
            "name": name,
            "crop": crop,
            "area_acres": area_acres,
            "soil_type": soil_type,
            "irrigation_method": irrigation_method,
            "latitude": lat_val,
            "longitude": lon_val,
            "created_at": created_at,
        }
    }), 201


@app.route("/api/water/schedule", methods=["POST"])
def water_schedule():
    data = request.get_json(silent=True) or {}
    crop = data.get("crop")
    if crop not in ALLOWED_CROPS:
        return jsonify({"error": "Supported crop is required."}), 400

    irrigation_method = data.get("irrigation_method") or "Drip"
    if irrigation_method not in ALLOWED_IRRIGATION_METHODS:
        return jsonify({"error": "Invalid irrigation method."}), 400

    try:
        area_acres = float(data.get("area_acres", 1.0))
        if not math.isfinite(area_acres) or not 0.05 <= area_acres <= 5000:
            raise ValueError()
    except (TypeError, ValueError):
        return jsonify({"error": "Area must be between 0.05 and 5000 acres."}), 400

    moisture_raw = data.get("soil_moisture")
    soil_moisture = None
    if moisture_raw not in (None, ""):
        try:
            soil_moisture = float(moisture_raw)
            if not 0 <= soil_moisture <= 100:
                raise ValueError()
        except (TypeError, ValueError):
            return jsonify({"error": "Soil moisture must be between 0 and 100."}), 400

    weather = None
    lat = data.get("latitude")
    lon = data.get("longitude")
    if lat not in (None, "") and lon not in (None, ""):
        try:
            weather = get_weather(float(lat), float(lon))
        except (TypeError, ValueError):
            weather = None

    plan = calculate_irrigation_plan(crop, area_acres, irrigation_method, soil_moisture, weather)
    return jsonify({"schedule": plan, "weather_used": bool(weather and weather.get("available"))})


@app.route("/api/water/logs", methods=["GET"])
def water_logs_api():
    with get_db() as db:
        rows = db.execute(
            "SELECT * FROM water_logs ORDER BY created_at DESC LIMIT 30"
        ).fetchall()
        totals = db.execute(
            """
            SELECT
                COALESCE(SUM(water_applied_liters), 0) AS total_applied,
                COALESCE(SUM(water_saved_liters), 0) AS total_saved,
                COALESCE(SUM(baseline_liters), 0) AS total_baseline,
                COALESCE(SUM(over_irrigation), 0) AS over_count
            FROM water_logs
            """
        ).fetchone()

    total_applied = round(float(totals["total_applied"]), 1)
    total_saved = round(float(totals["total_saved"]), 1)
    total_baseline = round(float(totals["total_baseline"]), 1)
    savings_pct = round((total_saved / total_baseline) * 100.0, 1) if total_baseline > 0 else 0.0

    return jsonify({
        "logs": [dict(r) for r in rows],
        "summary": {
            "total_applied_liters": total_applied,
            "total_saved_liters": total_saved,
            "total_baseline_liters": total_baseline,
            "over_irrigation_count": int(totals["over_count"]),
            "savings_pct": savings_pct,
        },
    })


@app.route("/api/water/log", methods=["POST"])
def log_water_usage():
    data = request.get_json(silent=True) or {}
    field_name = str(data.get("field_name") or "Main Field").strip()[:80] or "Main Field"
    field_id = data.get("field_id")
    crop = data.get("crop")
    irrigation_method = data.get("irrigation_method") or "Drip"
    data_source = "simulated" if data.get("data_source") == "simulated" else "manual"

    if crop not in ALLOWED_CROPS:
        return jsonify({"error": "Supported crop is required."}), 400
    if irrigation_method not in ALLOWED_IRRIGATION_METHODS:
        return jsonify({"error": "Select Drip, Sprinkler, or Flood / Furrow."}), 400

    try:
        area_acres = float(data.get("area_acres", 1.0))
        applied_liters = float(data.get("water_applied_liters"))
        if not (math.isfinite(area_acres) and 0.05 <= area_acres <= 5000):
            raise ValueError("Area must be between 0.05 and 5000 acres.")
        if not (math.isfinite(applied_liters) and 0 <= applied_liters <= 50_000_000):
            raise ValueError("Water applied must be a valid non-negative number.")
    except (TypeError, ValueError) as err:
        return jsonify({"error": str(err)}), 400

    soil_moisture = None
    if data.get("soil_moisture") not in (None, ""):
        try:
            soil_moisture = float(data["soil_moisture"])
            if not 0 <= soil_moisture <= 100:
                raise ValueError()
        except (TypeError, ValueError):
            return jsonify({"error": "Soil moisture must be between 0 and 100."}), 400

    weather = None
    if data.get("latitude") not in (None, "") and data.get("longitude") not in (None, ""):
        try:
            weather = get_weather(float(data["latitude"]), float(data["longitude"]))
        except (TypeError, ValueError):
            weather = None

    plan = calculate_irrigation_plan(crop, area_acres, irrigation_method, soil_moisture, weather)
    recommended = plan["recommended_liters"]
    baseline = plan["flood_baseline_liters"]

    excess_water = round(max(0.0, applied_liters - recommended), 1)
    excess_pct = (
        round((excess_water / recommended) * 100.0, 2)
        if recommended > 0
        else (100.0 if applied_liters > 0 else 0.0)
    )

    alerts = []
    exceeds_20pct = recommended > 0 and applied_liters > recommended * 1.20
    if exceeds_20pct:
        alerts.append(
            f"Over-irrigation alert flagged! Review alert details below. "
            f"Applied volume ({applied_liters:,.0f} L) exceeds recommended need ({recommended:,.0f} L) by more than 20%."
        )
    elif recommended == 0 and applied_liters > 0:
        alerts.append(
            f"Over-irrigation alert flagged! Review alert details below. "
            f"Applied volume ({applied_liters:,.0f} L) while scheduled crop need is 0 L."
        )

    if soil_moisture is not None and soil_moisture > plan["target_moisture_range"][1] and applied_liters > 0:
        alerts.append(f"Soil moisture ({soil_moisture}%) already exceeds {plan['target_moisture_range'][1]}% target.")
    if weather and weather.get("available") and ((weather.get("rain_probability") or 0) >= 60 or (weather.get("expected_rainfall") or 0) >= 10) and applied_liters > 0:
        alerts.append("Irrigated despite high rain probability / rainfall forecast.")

    over_irrigation = 1 if alerts else 0
    alert_reason = " ".join(alerts) if alerts else "Within recommended water budget."

    # Water saved compared to flood irrigation baseline (0 if over-irrigated or exceeded baseline)
    water_saved = round(max(0.0, baseline - applied_liters), 1) if not over_irrigation else 0.0
    created_at = now_iso()

    alert_outcome = None
    with get_db() as db:
        cur = db.execute(
            """
            INSERT INTO water_logs (
                field_id, field_name, crop, area_acres, soil_moisture,
                irrigation_method, water_applied_liters, recommended_liters,
                baseline_liters, water_saved_liters, over_irrigation,
                alert_reason, data_source, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                field_id,
                field_name,
                crop,
                area_acres,
                soil_moisture,
                irrigation_method,
                applied_liters,
                recommended,
                baseline,
                water_saved,
                over_irrigation,
                alert_reason,
                data_source,
                created_at,
            ),
        )
        log_id = cur.lastrowid

        if over_irrigation:
            push_body = (
                f"Applied volume ({applied_liters:,.0f} L) exceeds recommended need ({recommended:,.0f} L) by more than 20%. "
                f"Field: {field_name} · Crop: {crop} · Excess: {excess_pct:.2f}%."
                if exceeds_20pct
                else f"Over-irrigation on {field_name} ({crop}): {applied_liters:,.0f} L applied when recommended need is {recommended:,.0f} L."
            )
            corrective = (
                f"Stop irrigation on {field_name} immediately, inspect {irrigation_method} valves/flow meter, "
                f"check field drainage for {crop}, and pause watering until soil moisture drops inside "
                f"{plan['target_moisture_range'][0]}–{plan['target_moisture_range'][1]}%."
            )
            alert_outcome = create_agricultural_alert(
                db,
                alert_type="over_irrigation",
                severity="high",
                title="🚨 Over-Irrigation Alert!",
                message=alert_reason,
                push_body=push_body,
                corrective_action=corrective,
                field_name=field_name,
                crop=crop,
                user_id=session.get("user_id"),
                applied_water_liters=applied_liters,
                recommended_water_liters=recommended,
                excess_water_liters=excess_water,
                excess_percentage=excess_pct,
                dedup_key=f"over_irrigation:{field_name}:{crop}:{int(round(applied_liters))}:{int(round(recommended))}",
                metadata={"water_log_id": log_id, "irrigation_method": irrigation_method, "area_acres": area_acres},
            )

    return jsonify({
        "log": {
            "id": log_id,
            "field_name": field_name,
            "crop": crop,
            "area_acres": area_acres,
            "soil_moisture": soil_moisture,
            "irrigation_method": irrigation_method,
            "water_applied_liters": applied_liters,
            "recommended_liters": recommended,
            "baseline_liters": baseline,
            "excess_water_liters": excess_water,
            "excess_percentage": excess_pct,
            "water_saved_liters": water_saved,
            "over_irrigation": bool(over_irrigation),
            "alert_reason": alert_reason,
            "data_source": data_source,
            "created_at": created_at,
        },
        "plan": plan,
        "alert": alert_outcome["alert"] if alert_outcome else None,
        "duplicate_suppressed": alert_outcome["duplicate_suppressed"] if alert_outcome else False,
    }), 201


@app.route("/api/simulate", methods=["GET"])
def simulate_sensors():
    """Generate explicitly labelled simulated IoT soil/flow readings when hardware sensors are unavailable."""
    crop = request.args.get("crop") if request.args.get("crop") in ALLOWED_CROPS else "Maize"
    profile = CROP_WATER_PROFILES[crop]
    # Generate varied realistic simulation around crop target band
    moisture = round(random.uniform(max(18, profile["target_moisture_min"] - 10), min(86, profile["target_moisture_max"] + 12)), 1)
    ph = round(random.uniform(5.2, 8.1), 1)
    nitrogen = round(random.uniform(22, 85), 1)
    phosphorus = round(random.uniform(14, 55), 1)
    potassium = round(random.uniform(20, 75), 1)
    flow_lpm = round(random.uniform(18, 45), 1)

    return jsonify({
        "data_source": "simulated",
        "disclaimer": "Simulated sensor reading generated for testing because physical IoT hardware is not connected.",
        "crop": crop,
        "moisture": moisture,
        "ph": ph,
        "nitrogen": nitrogen,
        "phosphorus": phosphorus,
        "potassium": potassium,
        "flow_rate_lpm": flow_lpm,
        "timestamp": now_iso(),
    })


# ---------------- ROUTES: FRAGMENTED DATA (MANDI MARKET & ANALYTICS) ----------------

def _fetch_live_agmarknet(api_key: str, crop: str | None = None):
    params = {
        "api-key": api_key,
        "format": "json",
        "limit": "20",
    }
    if crop and crop in ALLOWED_CROPS:
        params["filters[commodity]"] = crop

    url = f"https://api.data.gov.in/resource/{AGMARKNET_RESOURCE_ID}?" + urlencode(params)
    with urlopen(url, timeout=10) as resp:
        payload = json.loads(resp.read().decode("utf-8"))

    records = []
    for item in payload.get("records", []):
        try:
            records.append({
                "crop": item.get("commodity") or crop or "Unknown",
                "market_name": item.get("market") or "Unknown APMC",
                "state": item.get("state") or "India",
                "min_price": float(item.get("min_price") or 0),
                "max_price": float(item.get("max_price") or 0),
                "modal_price": float(item.get("modal_price") or 0),
                "unit": "INR/Quintal",
                "price_date": item.get("arrival_date") or now_iso()[:10],
                "data_source": "agmarknet_live",
            })
        except (TypeError, ValueError):
            continue
    return records


@app.route("/api/market", methods=["GET", "POST"])
def market_api():
    if request.method == "POST":
        data = request.get_json(silent=True) or {}
        crop = data.get("crop")
        market_name = str(data.get("market_name") or "").strip()[:80]
        state = str(data.get("state") or "Karnataka").strip()[:60] or "Karnataka"
        if crop not in ALLOWED_CROPS:
            return jsonify({"error": "Supported crop is required."}), 400
        if not market_name:
            return jsonify({"error": "Market / Mandi name is required."}), 400
        try:
            min_p = float(data.get("min_price"))
            max_p = float(data.get("max_price"))
            modal_p = float(data.get("modal_price"))
            if not (min_p > 0 and max_p >= min_p and min_p <= modal_p <= max_p):
                raise ValueError()
        except (TypeError, ValueError):
            return jsonify({"error": "Enter valid min <= modal <= max prices."}), 400

        price_date = str(data.get("price_date") or now_iso()[:10])[:20]
        with get_db() as db:
            db.execute(
                """
                INSERT INTO market_prices (crop, market_name, state, min_price, max_price, modal_price, unit, price_date, data_source, created_at)
                VALUES (?, ?, ?, ?, ?, ?, 'INR/Quintal', ?, 'farmer_entry', ?)
                """,
                (crop, market_name, state, min_p, max_p, modal_p, price_date, now_iso()),
            )
        return jsonify({"success": True, "message": "Local mandi price saved."}), 201

    crop_filter = request.args.get("crop")
    if crop_filter not in ALLOWED_CROPS:
        crop_filter = None

    api_key = request.args.get("api_key") or os.environ.get("DATA_GOV_API_KEY")
    live_records = []
    source_mode = "sample_reference"
    status_note = "Showing sample reference mandi prices + farmer-logged entries. Set DATA_GOV_API_KEY for live Agmarknet data."

    if api_key:
        try:
            live_records = _fetch_live_agmarknet(api_key, crop_filter)
            if live_records:
                source_mode = "agmarknet_live"
                status_note = "Live mandi prices retrieved from data.gov.in Agmarknet."
            else:
                status_note = "Agmarknet returned no matching records; showing reference/local entries."
        except (HTTPError, URLError, TimeoutError, OSError, ValueError):
            status_note = "Live Agmarknet API unavailable; gracefully showing sample reference & farmer entries."

    with get_db() as db:
        if crop_filter:
            farmer_rows = db.execute(
                "SELECT crop, market_name, state, min_price, max_price, modal_price, unit, price_date, data_source FROM market_prices WHERE crop = ? ORDER BY created_at DESC LIMIT 20",
                (crop_filter,),
            ).fetchall()
        else:
            farmer_rows = db.execute(
                "SELECT crop, market_name, state, min_price, max_price, modal_price, unit, price_date, data_source FROM market_prices ORDER BY created_at DESC LIMIT 20"
            ).fetchall()

    farmer_records = [dict(r) for r in farmer_rows]
    sample_records = [
        {**item, "data_source": "sample_reference"}
        for item in SAMPLE_MANDI_PRICES
        if not crop_filter or item["crop"] == crop_filter
    ]

    combined = live_records + farmer_records + (sample_records if not live_records else [])

    modal_values = [r["modal_price"] for r in combined if r.get("modal_price")]
    avg_modal = round(sum(modal_values) / len(modal_values), 1) if modal_values else None
    highest = max(combined, key=lambda r: r.get("modal_price", 0), default=None)

    return jsonify({
        "source_mode": source_mode,
        "status_note": status_note,
        "records": combined,
        "analytics": {
            "average_modal_price": avg_modal,
            "best_market": highest,
            "record_count": len(combined),
        },
    })


@app.route("/api/analytics", methods=["GET"])
def centralized_analytics():
    with get_db() as db:
        analyses_count = db.execute("SELECT COUNT(*) FROM analyses").fetchone()[0]
        latest_analysis = db.execute(
            "SELECT analysis_id, created_at, crop, moisture, ph, field_name, data_source FROM analyses ORDER BY created_at DESC LIMIT 1"
        ).fetchone()
        trend_rows = db.execute(
            "SELECT created_at, moisture, ph, crop FROM analyses ORDER BY created_at DESC LIMIT 10"
        ).fetchall()
        water_summary = db.execute(
            """
            SELECT COALESCE(SUM(water_applied_liters), 0) AS applied,
                   COALESCE(SUM(water_saved_liters), 0) AS saved,
                   COALESCE(SUM(over_irrigation), 0) AS over_count
            FROM water_logs
            """
        ).fetchone()
        latest_scan = db.execute(
            "SELECT scan_id, created_at, crop, condition, condition_code, severity, severity_code, healthy_green_pct FROM leaf_scans ORDER BY created_at DESC LIMIT 1"
        ).fetchone()
        unread_alerts = db.execute(
            "SELECT COUNT(*) FROM notifications WHERE is_read = 0"
        ).fetchone()[0]
        fields_count = db.execute("SELECT COUNT(*) FROM fields").fetchone()[0]

    return jsonify({
        "analyses_count": analyses_count,
        "fields_count": fields_count,
        "unread_alerts": unread_alerts,
        "latest_analysis": dict(latest_analysis) if latest_analysis else None,
        "trends": [
            {
                "date": r["created_at"][:10],
                "timestamp": r["created_at"],
                "moisture": r["moisture"],
                "ph": r["ph"],
                "crop": r["crop"],
            }
            for r in reversed(trend_rows)
        ],
        "water_summary": {
            "total_applied_liters": round(float(water_summary["applied"]), 1),
            "total_saved_liters": round(float(water_summary["saved"]), 1),
            "over_irrigation_count": int(water_summary["over_count"]),
        },
        "latest_leaf_scan": dict(latest_scan) if latest_scan else None,
    })


# ---------------- ROUTES: CROP LEAF STRESS DETECTION ----------------

@app.route("/api/leaf-scan", methods=["POST"])
def leaf_scan():
    if "image" not in request.files:
        return jsonify({"error": "Please upload a crop leaf image file."}), 400

    file = request.files["image"]
    if not file or not file.filename:
        return jsonify({"error": "No image file selected."}), 400

    crop = str(request.form.get("crop") or "Unspecified").strip()
    if crop and crop != "Unspecified" and crop not in ALLOWED_CROPS:
        crop = "Unspecified"
    field_name = str(request.form.get("field_name") or "Main Field").strip()[:80] or "Main Field"

    image_bytes = file.read()
    if not image_bytes:
        return jsonify({"error": "Uploaded image is empty."}), 400

    try:
        result = analyze_leaf_image(image_bytes, crop=crop)
    except Exception:
        return jsonify({"error": "Could not decode image. Upload a valid PNG, JPG, or WEBP leaf photo."}), 400

    scan_id = str(uuid.uuid4())
    created_at = now_iso()
    metrics = result["metrics"]

    with get_db() as db:
        db.execute(
            """
            INSERT INTO leaf_scans (
                scan_id, created_at, crop, field_name, filename,
                model_backend, condition_code, condition, severity, severity_code,
                healthy_green_pct, chlorosis_yellow_pct, necrotic_spot_pct,
                pale_damage_pct, mean_exg, metrics_json, recommendations_json
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                scan_id,
                created_at,
                result["crop"],
                field_name,
                file.filename[:120],
                result["model_backend"],
                result["condition_code"],
                result["condition"],
                result["severity"],
                result["severity_code"],
                metrics["healthy_green_pct"],
                metrics["chlorosis_yellow_pct"],
                metrics["necrotic_spot_pct"],
                metrics["pale_damage_pct"],
                metrics["mean_exg"],
                json.dumps(metrics),
                json.dumps(result["recommendations"]),
            ),
        )

        alert_outcome = None
        if result["valid_leaf"] and result["severity_code"] in ("low", "moderate", "high"):
            cond_code = result["condition_code"]
            if cond_code == "pest_damage":
                a_type = "pest_attack"
                a_title = f"🐛 Pest Attack Alert ({result['crop']} · {field_name})"
            elif cond_code in ("fungal_spot", "mixed_stress"):
                a_type = "crop_disease"
                a_title = f"🍂 Crop Disease Alert ({result['crop']} · {field_name})"
            elif cond_code == "nitrogen_deficiency":
                a_type = "crop_disease"
                a_title = f"🌱 Nitrogen Stress Alert ({result['crop']} · {field_name})"
            else:
                a_type = "crop_disease"
                a_title = f"🌾 Crop Stress Alert ({result['crop']} · {field_name})"

            alert_outcome = create_agricultural_alert(
                db,
                alert_type=a_type,
                severity=result["severity_code"],
                title=a_title,
                message=f"{result['condition']} — Severity: {result['severity']}. {result['recommendations'][0]}",
                corrective_action=" ".join(result["recommendations"]),
                field_name=field_name,
                crop=result["crop"],
                user_id=session.get("user_id"),
                dedup_key=f"{a_type}:{field_name}:{result['crop']}:{cond_code}:{result['severity_code']}",
                metadata={"scan_id": scan_id, "metrics": metrics},
                send_push=(result["severity_code"] in ("moderate", "high")),
            )

    return jsonify({
        "scan_id": scan_id,
        "created_at": created_at,
        "field_name": field_name,
        "alert": alert_outcome["alert"] if alert_outcome else None,
        **result,
    })


@app.route("/api/leaf-scans", methods=["GET"])
def leaf_scans_history():
    with get_db() as db:
        rows = db.execute(
            """
            SELECT scan_id, created_at, crop, field_name, filename, model_backend,
                   condition_code, condition, severity, severity_code,
                   healthy_green_pct, chlorosis_yellow_pct, necrotic_spot_pct, pale_damage_pct, mean_exg
            FROM leaf_scans
            ORDER BY created_at DESC
            LIMIT 20
            """
        ).fetchall()
    return jsonify({"scans": [dict(r) for r in rows]})


# ---------------- ROUTES: NOTIFICATIONS, ALERTS & PUSH ----------------

@app.route("/alerts/<alert_id>")
def alert_details_page(alert_id):
    with get_db() as db:
        row = db.execute(
            "SELECT * FROM agricultural_alerts WHERE alert_id = ?",
            (alert_id,),
        ).fetchone()
        deliveries = db.execute(
            "SELECT * FROM sms_deliveries WHERE alert_id = ? ORDER BY created_at DESC",
            (alert_id,),
        ).fetchall()
    return render_template(
        "alert_detail.html",
        alert=dict(row) if row else None,
        deliveries=[dict(d) for d in deliveries],
        alert_id=alert_id,
    )


@app.route("/sw.js")
def pwa_service_worker():
    sw_path = BASE_DIR / "static" / "js" / "sw.js"
    return Response(
        sw_path.read_text(encoding="utf-8"),
        mimetype="application/javascript",
        headers={"Service-Worker-Allowed": "/"},
    )


@app.route("/firebase-messaging-sw.js")
def firebase_messaging_sw():
    sw_path = BASE_DIR / "static" / "js" / "firebase-messaging-sw.js"
    return Response(sw_path.read_text(encoding="utf-8"), mimetype="application/javascript")


@app.route("/manifest.webmanifest")
def web_manifest():
    manifest_path = BASE_DIR / "static" / "manifest.webmanifest"
    return Response(manifest_path.read_text(encoding="utf-8"), mimetype="application/manifest+json")


@app.route("/api/push/config", methods=["GET"])
def push_config_api():
    return jsonify(get_push_status())


@app.route("/api/push/register-token", methods=["POST"])
def push_register_token():
    data = request.get_json(silent=True) or {}
    subscription = data.get("subscription")
    if isinstance(subscription, dict) and subscription.get("endpoint") and isinstance(subscription.get("keys"), dict):
        token = json.dumps(
            {
                "endpoint": str(subscription["endpoint"]).strip(),
                "keys": {
                    "p256dh": str(subscription["keys"].get("p256dh") or "").strip(),
                    "auth": str(subscription["keys"].get("auth") or "").strip(),
                },
            },
            sort_keys=True,
        )
    else:
        token = str(data.get("token") or "").strip()

    previous_token = str(data.get("previous_token") or "").strip()
    device_name = str(data.get("device_name") or "Android Browser").strip()[:80] or "Android Browser"
    platform = str(data.get("platform") or "android_web").strip()[:40] or "android_web"

    if len(token) < 20 or len(token) > 4096:
        return jsonify({"error": "A valid FCM device token or Web Push subscription is required."}), 400

    user_id = session.get("user_id")
    now = now_iso()

    with get_db() as db:
        if previous_token and previous_token != token:
            db.execute(
                "UPDATE device_tokens SET is_active = 0, updated_at = ? WHERE token = ?",
                (now, previous_token),
            )

        existing = db.execute(
            "SELECT id FROM device_tokens WHERE token = ?",
            (token,),
        ).fetchone()

        if existing:
            db.execute(
                """
                UPDATE device_tokens
                SET user_id = COALESCE(?, user_id),
                    device_name = ?,
                    platform = ?,
                    is_active = 1,
                    updated_at = ?
                WHERE id = ?
                """,
                (user_id, device_name, platform, now, existing["id"]),
            )
            device_id = existing["id"]
        else:
            cur = db.execute(
                """
                INSERT INTO device_tokens (token, user_id, device_name, platform, is_active, created_at, updated_at)
                VALUES (?, ?, ?, ?, 1, ?, ?)
                """,
                (token, user_id, device_name, platform, now, now),
            )
            device_id = cur.lastrowid

    return jsonify({
        "success": True,
        "device_id": device_id,
        "device_name": device_name,
        "platform": platform,
        "user_id": user_id,
        "message": "Device token registered securely on server.",
    }), 201


@app.route("/api/push/devices", methods=["GET"])
def push_list_devices():
    user_id = session.get("user_id")
    with get_db() as db:
        if user_id:
            rows = db.execute(
                "SELECT id, token, user_id, device_name, platform, is_active, created_at, updated_at FROM device_tokens WHERE user_id = ? OR user_id IS NULL ORDER BY updated_at DESC",
                (user_id,),
            ).fetchall()
        else:
            rows = db.execute(
                "SELECT id, token, user_id, device_name, platform, is_active, created_at, updated_at FROM device_tokens ORDER BY updated_at DESC"
            ).fetchall()

    devices = []
    for r in rows:
        devices.append({
            "id": r["id"],
            "token_preview": mask_token_preview(r["token"]),
            "user_id": r["user_id"],
            "device_name": r["device_name"],
            "platform": r["platform"],
            "is_active": bool(r["is_active"]),
            "created_at": r["created_at"],
            "updated_at": r["updated_at"],
        })
    return jsonify({"devices": devices})


@app.route("/api/push/devices/<int:device_id>", methods=["DELETE"])
def push_delete_device(device_id):
    with get_db() as db:
        db.execute("UPDATE device_tokens SET is_active = 0, updated_at = ? WHERE id = ?", (now_iso(), device_id))
    return jsonify({"success": True})


@app.route("/api/push/send-test", methods=["POST"])
def push_send_test():
    data = request.get_json(silent=True) or {}
    field_name = str(data.get("field_name") or "Main Field").strip()[:80]
    crop = data.get("crop") if data.get("crop") in ALLOWED_CROPS else "Maize"

    with get_db() as db:
        outcome = create_agricultural_alert(
            db,
            alert_type="over_irrigation",
            severity="high",
            title="🚨 Over-Irrigation Alert!",
            message="Test verification alert: Applied volume (95,000 L) exceeds recommended need (41,458 L) by more than 20%.",
            push_body=f"Applied volume (95,000 L) exceeds recommended need (41,458 L) by more than 20%. Field: {field_name} · Crop: {crop} · Excess: 129.15%.",
            corrective_action="Stop irrigation immediately, inspect drip valves, and verify soil moisture before resuming.",
            field_name=field_name,
            crop=crop,
            user_id=session.get("user_id"),
            applied_water_liters=95000.0,
            recommended_water_liters=41458.0,
            excess_water_liters=53542.0,
            excess_percentage=129.15,
            dedup_key=None,  # explicit test triggers new alert
            send_push=True,
        )

    return jsonify(outcome)


def _detect_lan_ip() -> str | None:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            ip = s.getsockname()[0]
            if ip and not ip.startswith("127."):
                return ip
    except OSError:
        pass
    return None


@app.route("/api/sms/status", methods=["GET"])
def sms_status():
    phone_number = session.get("phone_number")
    if not phone_number and session.get("user_id"):
        with get_db() as db:
            row = db.execute("SELECT phone_number FROM users WHERE user_id = ?", (session["user_id"],)).fetchone()
            if row and row["phone_number"]:
                phone_number = row["phone_number"]
                session["phone_number"] = phone_number

    lan_ip = _detect_lan_ip()
    port = request.host.split(":")[1] if ":" in (request.host or "") else "5000"
    mobile_url = f"http://{lan_ip}:{port}" if lan_ip else None

    return jsonify({
        "gateway": get_sms_gateway_status(),
        "phone_number": phone_number,
        "phone_preview": mask_phone(phone_number) if phone_number else None,
        "mobile_url": mobile_url,
        "authenticated": "user_id" in session,
    })


@app.route("/api/sms/phone", methods=["POST"])
def sms_save_phone():
    data = request.get_json(silent=True) or {}
    phone_raw = str(data.get("phone_number") or "").strip()
    try:
        phone_number = normalize_phone_number(phone_raw)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    session["phone_number"] = phone_number
    if session.get("user_id"):
        with get_db() as db:
            db.execute(
                "UPDATE users SET phone_number = ? WHERE user_id = ?",
                (phone_number, session["user_id"]),
            )

    return jsonify({
        "success": True,
        "phone_number": phone_number,
        "phone_preview": mask_phone(phone_number),
        "gateway": get_sms_gateway_status(),
        "message": f"Mobile number {mask_phone(phone_number)} saved for SMS alerts.",
    })


@app.route("/api/sms/config", methods=["POST"])
def sms_save_config():
    data = request.get_json(silent=True) or {}
    try:
        gateway = save_sms_gateway_config(
            provider=data.get("provider", ""),
            ntfy_topic=data.get("ntfy_topic", ""),
            ntfy_server=data.get("ntfy_server", "https://ntfy.sh"),
            telegram_bot_token=data.get("telegram_bot_token", ""),
            telegram_chat_id=data.get("telegram_chat_id", ""),
            smtp_email=data.get("smtp_email", ""),
            smtp_app_password=data.get("smtp_app_password", ""),
            alert_to_email=data.get("alert_to_email", ""),
            smtp_host=data.get("smtp_host", "smtp.gmail.com"),
            smtp_port=data.get("smtp_port", "465"),
            account_sid=data.get("account_sid", ""),
            auth_token=data.get("auth_token", ""),
            from_number=data.get("from_number", ""),
            fast2sms_api_key=data.get("fast2sms_api_key", ""),
        )
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    return jsonify({
        "success": True,
        "gateway": gateway,
        "message": f"Phone alert channel ({gateway.get('provider')}) configured and saved on server (.env).",
    })


@app.route("/api/sms/send-test", methods=["POST"])
def sms_send_test():
    data = request.get_json(silent=True) or {}
    field_name = str(data.get("field_name") or "Main Field").strip()[:80]
    crop = data.get("crop") if data.get("crop") in ALLOWED_CROPS else "Maize"
    phone_raw = str(data.get("phone_number") or "").strip()

    target_phone = session.get("phone_number")
    if phone_raw:
        try:
            target_phone = normalize_phone_number(phone_raw)
            session["phone_number"] = target_phone
            if session.get("user_id"):
                with get_db() as db:
                    db.execute("UPDATE users SET phone_number = ? WHERE user_id = ?", (target_phone, session["user_id"]))
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400

    with get_db() as db:
        outcome = create_agricultural_alert(
            db,
            alert_type="over_irrigation",
            severity="high",
            title="🚨 Over-Irrigation Alert!",
            message="Test verification alert: Applied volume (95,000 L) exceeds recommended need (41,458 L) by more than 20%.",
            push_body=f"Applied volume (95,000 L) exceeds recommended need (41,458 L) by more than 20%. Field: {field_name} · Crop: {crop} · Excess: 129.15%.",
            corrective_action="Stop irrigation immediately, inspect drip valves, and verify soil moisture before resuming.",
            field_name=field_name,
            crop=crop,
            user_id=session.get("user_id"),
            target_phone=target_phone,
            applied_water_liters=95000.0,
            recommended_water_liters=41458.0,
            excess_water_liters=53542.0,
            excess_percentage=129.15,
            dedup_key=None,  # explicit test triggers new alert
            send_sms=True,
        )

    return jsonify(outcome)


@app.route("/api/alerts/test", methods=["POST"])
def alerts_trigger_test():
    data = request.get_json(silent=True) or {}
    field_name = str(data.get("field_name") or "Main Field").strip()[:80]
    crop = data.get("crop") if data.get("crop") in ALLOWED_CROPS else "Maize"

    with get_db() as db:
        outcome = create_agricultural_alert(
            db,
            alert_type="over_irrigation",
            severity="high",
            title="🚨 Over-Irrigation Alert!",
            message="Test verification alert: Applied volume (95,000 L) exceeds recommended need (41,458 L) by more than 20%.",
            corrective_action="Stop irrigation immediately, inspect drip valves, and verify soil moisture before resuming.",
            field_name=field_name,
            crop=crop,
            user_id=session.get("user_id"),
            applied_water_liters=95000.0,
            recommended_water_liters=41458.0,
            excess_water_liters=53542.0,
            excess_percentage=129.15,
            dedup_key=None,
            send_sms=False,
        )

    return jsonify(outcome)


@app.route("/api/alerts", methods=["GET"])
def list_alerts():
    status_filter = request.args.get("status")
    type_filter = request.args.get("alert_type")
    query = "SELECT * FROM agricultural_alerts WHERE 1=1"
    params = []
    if status_filter in ("unread", "read", "resolved"):
        query += " AND status = ?"
        params.append(status_filter)
    if type_filter:
        query += " AND alert_type = ?"
        params.append(type_filter)
    query += " ORDER BY created_at DESC LIMIT 40"

    with get_db() as db:
        alerts = [dict(r) for r in db.execute(query, params).fetchall()]
        unread_count = db.execute("SELECT COUNT(*) FROM agricultural_alerts WHERE status = 'unread'").fetchone()[0]
        sms_deliveries = [
            dict(r)
            for r in db.execute(
                "SELECT * FROM sms_deliveries ORDER BY created_at DESC LIMIT 40"
            ).fetchall()
        ]
    return jsonify({
        "alerts": alerts,
        "unread_count": unread_count,
        "deliveries": sms_deliveries,
        "sms_deliveries": sms_deliveries,
    })


@app.route("/api/alerts/<alert_id>", methods=["GET"])
def get_alert_detail(alert_id):
    with get_db() as db:
        row = db.execute("SELECT * FROM agricultural_alerts WHERE alert_id = ?", (alert_id,)).fetchone()
        if not row:
            return jsonify({"error": "Alert not found."}), 404
        sms_deliveries = [
            dict(r)
            for r in db.execute(
                "SELECT * FROM sms_deliveries WHERE alert_id = ? ORDER BY created_at DESC",
                (alert_id,),
            ).fetchall()
        ]
    return jsonify({"alert": dict(row), "deliveries": sms_deliveries, "sms_deliveries": sms_deliveries})


@app.route("/api/alerts/<alert_id>/read", methods=["POST"])
def mark_alert_read(alert_id):
    now = now_iso()
    with get_db() as db:
        row = db.execute("SELECT status FROM agricultural_alerts WHERE alert_id = ?", (alert_id,)).fetchone()
        if not row:
            return jsonify({"error": "Alert not found."}), 404
        if row["status"] == "unread":
            db.execute("UPDATE agricultural_alerts SET status = 'read', read_at = ? WHERE alert_id = ?", (now, alert_id))
        db.execute("UPDATE notifications SET is_read = 1 WHERE alert_id = ?", (alert_id,))
    return jsonify({"success": True, "alert_id": alert_id, "status": "read" if row["status"] == "unread" else row["status"]})


@app.route("/api/alerts/<alert_id>/resolve", methods=["POST"])
def resolve_alert(alert_id):
    now = now_iso()
    with get_db() as db:
        row = db.execute("SELECT 1 FROM agricultural_alerts WHERE alert_id = ?", (alert_id,)).fetchone()
        if not row:
            return jsonify({"error": "Alert not found."}), 404
        db.execute(
            "UPDATE agricultural_alerts SET status = 'resolved', read_at = COALESCE(read_at, ?), resolved_at = ? WHERE alert_id = ?",
            (now, now, alert_id),
        )
        db.execute("UPDATE notifications SET is_read = 1 WHERE alert_id = ?", (alert_id,))
    return jsonify({"success": True, "alert_id": alert_id, "status": "resolved"})


@app.route("/api/notifications", methods=["GET"])
def get_notifications():
    with get_db() as db:
        rows = db.execute(
            "SELECT * FROM notifications ORDER BY created_at DESC LIMIT 30"
        ).fetchall()
        unread = db.execute(
            "SELECT COUNT(*) FROM notifications WHERE is_read = 0"
        ).fetchone()[0]
    return jsonify({"notifications": [dict(r) for r in rows], "unread_count": unread})


@app.route("/api/notifications/read", methods=["POST"])
def mark_notifications_read():
    data = request.get_json(silent=True) or {}
    notif_id = data.get("id")
    now = now_iso()
    with get_db() as db:
        if notif_id is not None:
            db.execute("UPDATE notifications SET is_read = 1 WHERE id = ?", (notif_id,))
            row = db.execute("SELECT alert_id FROM notifications WHERE id = ?", (notif_id,)).fetchone()
            if row and row["alert_id"]:
                db.execute(
                    "UPDATE agricultural_alerts SET status = CASE WHEN status = 'unread' THEN 'read' ELSE status END, read_at = COALESCE(read_at, ?) WHERE alert_id = ?",
                    (now, row["alert_id"]),
                )
        else:
            db.execute("UPDATE notifications SET is_read = 1")
            db.execute(
                "UPDATE agricultural_alerts SET status = CASE WHEN status = 'unread' THEN 'read' ELSE status END, read_at = COALESCE(read_at, ?)",
                (now,),
            )
    return jsonify({"success": True})


initialize_database()

if __name__ == "__main__":
    host = os.environ.get("FARMPULSE_HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "5000"))
    lan_ip = _detect_lan_ip()
    print(f"FarmPulse AI backend starting on http://127.0.0.1:{port}")
    if lan_ip:
        print(f"Mobile phone (same Wi-Fi): http://{lan_ip}:{port}")
    app.run(host=host, port=port, debug=True)
