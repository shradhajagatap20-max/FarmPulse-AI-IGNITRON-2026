"""
Genuine optical / computer-vision leaf stress analyzer using Pillow.

Architecture note:
- Uses deterministic RGB/HSV and Excess Green (ExG) pixel analysis rather than
  a fabricated neural-network prediction.
- Designed with a clean `analyze_leaf_image()` entry point and `MODEL_BACKEND`
  constant so a trained TensorFlow Lite / ONNX / PyTorch plant-pathology model
  can be plugged in later without changing Flask routes or frontend contracts.
"""

from __future__ import annotations

import colorsys
import io
from typing import Any

from PIL import Image

MODEL_BACKEND = "cv_hsv_exg_v1"
MAX_ANALYSIS_SIDE = 256


def _is_background_pixel(r: int, g: int, b: int, s: float, v: float) -> bool:
    """Filter plain bright/white, very dark shadow, and neutral gray backgrounds."""
    if v < 0.08:
        return True
    if v > 0.92 and s < 0.14:
        return True
    if s < 0.08 and 0.15 <= v <= 0.92:
        return True
    return False


def analyze_leaf_image(image_bytes: bytes, crop: str = "") -> dict[str, Any]:
    """
    Analyze an uploaded crop leaf image for optical stress indicators.

    Measures real pixel ratios on isolated foreground pixels:
    - healthy_green_pct: vibrant green foliage (HSV hue ~72°-165°, healthy ExG)
    - chlorosis_yellow_pct: yellow/pale-green shift (HSV hue ~36°-72°) -> N-deficiency signal
    - necrotic_spot_pct: dark brown/rust/black lesions (hue < 42° & low-mid value, or dark spots) -> fungal spot signal
    - pale_damage_pct: bleached/stippled or high-brightness damaged patches -> pest/abiotic damage signal
    """
    with Image.open(io.BytesIO(image_bytes)) as img:
        orig_width, orig_height = img.size
        rgb_img = img.convert("RGB")
        rgb_img.thumbnail((MAX_ANALYSIS_SIDE, MAX_ANALYSIS_SIDE))
        width, height = rgb_img.size
        pixels = list(rgb_img.getdata())

    total_pixels = len(pixels)
    if total_pixels == 0:
        raise ValueError("Image contains no pixels.")

    fg_count = 0
    green_count = 0
    yellow_count = 0
    necrotic_count = 0
    pale_damage_count = 0
    exg_sum = 0.0

    # Also track spatial lesion transitions (adjacent pixel jumps inside foreground)
    fg_flags = [False] * total_pixels
    lesion_flags = [False] * total_pixels

    for idx, (r, g, b) in enumerate(pixels):
        rf, gf, bf = r / 255.0, g / 255.0, b / 255.0
        h, s, v = colorsys.rgb_to_hsv(rf, gf, bf)
        hue_deg = h * 360.0

        if _is_background_pixel(r, g, b, s, v):
            continue

        fg_count += 1
        fg_flags[idx] = True

        denom = rf + gf + bf
        exg = ((2.0 * gf) - rf - bf) / denom if denom > 0.001 else 0.0
        exg_sum += exg

        # Classify foreground pixel by optical color signature
        # 1. Necrotic / fungal dark brown, rust, or dark lesion pixels
        if (hue_deg <= 42.0 or hue_deg >= 330.0) and v < 0.55 and s >= 0.16:
            necrotic_count += 1
            lesion_flags[idx] = True
        elif v < 0.24 and s >= 0.12 and gf <= rf * 1.15:
            necrotic_count += 1
            lesion_flags[idx] = True
        # 2. Chlorosis / yellowing (nitrogen deficiency or early senescence)
        elif 36.0 <= hue_deg < 72.0 and s >= 0.20 and v >= 0.30:
            yellow_count += 1
        # 3. Healthy chlorophyll green
        elif 72.0 <= hue_deg <= 168.0 and s >= 0.18 and v >= 0.18 and exg >= 0.02:
            green_count += 1
        # 4. Pale / bleached / stippled / non-green plant tissue
        elif (hue_deg <= 48.0 and v >= 0.55 and s >= 0.14) or (s < 0.22 and v > 0.45):
            pale_damage_count += 1
            lesion_flags[idx] = True
        elif 72.0 <= hue_deg <= 168.0 and v >= 0.18:
            green_count += 1
        else:
            pale_damage_count += 1

    fg_coverage_pct = round((fg_count / total_pixels) * 100.0, 1)

    if fg_count < max(30, int(total_pixels * 0.06)):
        return {
            "valid_leaf": False,
            "model_backend": MODEL_BACKEND,
            "is_trained_ml": False,
            "crop": crop or "Unspecified",
            "condition_code": "unclear_image",
            "condition": "Unclear / insufficient leaf region",
            "severity": "Unknown",
            "severity_code": "unknown",
            "confidence_note": "Low foreground plant-pixel coverage; could not isolate leaf surface.",
            "metrics": {
                "image_dimensions": f"{orig_width}x{orig_height}",
                "sampled_dimensions": f"{width}x{height}",
                "leaf_pixel_coverage_pct": fg_coverage_pct,
                "healthy_green_pct": 0.0,
                "chlorosis_yellow_pct": 0.0,
                "necrotic_spot_pct": 0.0,
                "pale_damage_pct": 0.0,
                "mean_exg": 0.0,
                "spot_fragmentation_pct": 0.0,
            },
            "recommendations": [
                "Capture a closer, well-lit photo of a single leaf against a plain background.",
                "Avoid blurry shots or strong shadows so leaf color and spots are clearly visible.",
            ],
            "limitations": (
                "This module uses optical HSV color and Excess Green (ExG) pixel heuristics, "
                "not a trained deep-learning plant-pathology model. Always verify field symptoms "
                "with a local agronomist or Krishi Vigyan Kendra (KVK)."
            ),
        }

    # Estimate spot fragmentation (boundaries between lesion pixels and healthy leaf pixels)
    transitions = 0
    for y in range(height):
        row_offset = y * width
        for x in range(width - 1):
            i = row_offset + x
            if fg_flags[i] and fg_flags[i + 1] and lesion_flags[i] != lesion_flags[i + 1]:
                transitions += 1

    healthy_pct = round((green_count / fg_count) * 100.0, 1)
    yellow_pct = round((yellow_count / fg_count) * 100.0, 1)
    necrotic_pct = round((necrotic_count / fg_count) * 100.0, 1)
    pale_pct = round((pale_damage_count / fg_count) * 100.0, 1)
    mean_exg = round(exg_sum / fg_count, 3)
    frag_pct = round((transitions / fg_count) * 100.0, 1)

    total_stress_pct = yellow_pct + necrotic_pct + pale_pct

    # Transparent rule-based optical stress classification
    if total_stress_pct < 12.0 and healthy_pct >= 72.0 and mean_exg >= 0.08:
        condition_code = "healthy"
        condition = "Healthy Leaf Appearance"
        severity_code = "none"
        severity = "None / Low"
        recs = [
            "Leaf canopy appears predominantly green with minimal discoloration or spotting.",
            "Continue routine weekly scouting on both upper and lower leaf surfaces.",
        ]
    elif necrotic_pct >= 8.0 and (necrotic_pct >= yellow_pct * 0.7 or frag_pct >= 4.0):
        condition_code = "fungal_spot"
        condition = "Possible Fungal Leaf Spot / Blight"
        if necrotic_pct >= 25.0 or total_stress_pct >= 45.0:
            severity_code = "high"
            severity = "High"
        elif necrotic_pct >= 14.0 or total_stress_pct >= 25.0:
            severity_code = "moderate"
            severity = "Moderate"
        else:
            severity_code = "low"
            severity = "Low"
        recs = [
            "Inspect dark brown/necrotic spots under leaves and avoid overhead evening irrigation that prolongs leaf wetness.",
            "Remove severely infected lower leaves away from the field and consult a local KVK/agronomist before applying any fungicide.",
        ]
    elif yellow_pct >= 15.0 and yellow_pct >= necrotic_pct and yellow_pct >= pale_pct:
        condition_code = "nitrogen_deficiency"
        condition = "Possible Nitrogen Deficiency (Chlorosis)"
        if yellow_pct >= 40.0:
            severity_code = "high"
            severity = "High"
        elif yellow_pct >= 25.0:
            severity_code = "moderate"
            severity = "Moderate"
        else:
            severity_code = "low"
            severity = "Low"
        recs = [
            "Uniform yellowing (especially on older lower leaves) can indicate nitrogen deficiency or waterlogging stress.",
            "Cross-check with your Soil & NPK test values and apply split nitrogen or organic compost according to local extension guidance.",
        ]
    elif pale_pct >= 12.0:
        condition_code = "pest_damage"
        condition = "Possible Pest Stippling / Chewing Stress"
        if pale_pct >= 30.0 or total_stress_pct >= 45.0:
            severity_code = "high"
            severity = "High"
        elif pale_pct >= 18.0:
            severity_code = "moderate"
            severity = "Moderate"
        else:
            severity_code = "low"
            severity = "Low"
        recs = [
            "Check undersides of leaves and growing tips for sap-sucking insects (aphids, whiteflies, mites) or chewing caterpillars.",
            "Consider neem-based botanical sprays or sticky traps if pests are confirmed; consult local extension staff for severe outbreaks.",
        ]
    else:
        condition_code = "mixed_stress"
        condition = "Early / Mixed Leaf Stress"
        severity_code = "moderate" if total_stress_pct >= 28.0 else "low"
        severity = "Moderate" if total_stress_pct >= 28.0 else "Low"
        recs = [
            "Mild mixed yellowing or surface discoloration detected; verify soil moisture, drainage, and undersides of leaves.",
            "Re-check affected plants in 2–3 days and consult a local agronomist if spots spread.",
        ]

    return {
        "valid_leaf": True,
        "model_backend": MODEL_BACKEND,
        "is_trained_ml": False,
        "crop": crop or "Unspecified",
        "condition_code": condition_code,
        "condition": condition,
        "severity": severity,
        "severity_code": severity_code,
        "confidence_note": (
            f"Measured on {fg_count} foreground leaf pixels ({fg_coverage_pct}% of image): "
            f"{healthy_pct}% green, {yellow_pct}% yellow, {necrotic_pct}% dark/necrotic, {pale_pct}% pale/damaged."
        ),
        "metrics": {
            "image_dimensions": f"{orig_width}x{orig_height}",
            "sampled_dimensions": f"{width}x{height}",
            "leaf_pixel_coverage_pct": fg_coverage_pct,
            "healthy_green_pct": healthy_pct,
            "chlorosis_yellow_pct": yellow_pct,
            "necrotic_spot_pct": necrotic_pct,
            "pale_damage_pct": pale_pct,
            "mean_exg": mean_exg,
            "spot_fragmentation_pct": frag_pct,
        },
        "recommendations": recs,
        "limitations": (
            "Optical HSV/Excess-Green pixel analysis detects visible discoloration and spotting only; "
            "it is not a trained species-level disease classifier. Lighting conditions affect color ratios—confirm "
            "before applying chemical sprays."
        ),
    }
