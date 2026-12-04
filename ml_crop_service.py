"""
Inference service for the trained RandomForest crop-suitability model.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "models" / "crop_rf_model.json"
META_PATH = BASE_DIR / "models" / "crop_model_meta.json"

FARMPULSE_TO_DATASET = {
    "Maize": "maize",
    "Paddy": "rice",
    "Cotton": "cotton",
}

_cached_model: dict[str, Any] | None = None
_cached_meta: dict[str, Any] | None = None


def _load_artifacts() -> tuple[dict[str, Any] | None, dict[str, Any] | None]:
    global _cached_model, _cached_meta
    if _cached_model is not None and _cached_meta is not None:
        return _cached_model, _cached_meta

    if not MODEL_PATH.is_file() or not META_PATH.is_file():
        return None, None

    _cached_model = json.loads(MODEL_PATH.read_text(encoding="utf-8"))
    _cached_meta = json.loads(META_PATH.read_text(encoding="utf-8"))
    return _cached_model, _cached_meta


def get_ml_model_info() -> dict[str, Any]:
    _, meta = _load_artifacts()
    if meta is None:
        return {
            "ready": False,
            "is_trained_ml": False,
            "message": "Trained model artifacts not found. Run train_crop_model.py first.",
        }
    return {
        "ready": True,
        "is_trained_ml": True,
        **meta,
    }


def _predict_tree_probs(node: dict[str, Any], row: np.ndarray) -> list[float]:
    while not node["leaf"]:
        if row[node["feature"]] <= node["threshold"]:
            node = node["left"]
        else:
            node = node["right"]
    return node["probs"]


def _display_crop_label(label: str) -> str:
    if label == "rice":
        return "Rice (Paddy)"
    return label.replace("_", " ").title()


def predict_crop_suitability(
    *,
    nitrogen: float,
    phosphorus: float,
    potassium: float,
    temperature: float,
    humidity: float,
    ph: float,
    rainfall: float,
    selected_crop: str | None = None,
) -> dict[str, Any]:
    model, meta = _load_artifacts()
    if model is None or meta is None:
        return {
            "ready": False,
            "is_trained_ml": False,
            "error": "Trained crop model is not available. Run train_crop_model.py.",
        }

    classes: list[str] = model["classes"]
    trees: list[dict[str, Any]] = model["trees"]
    n_classes = len(classes)

    vec = np.array(
        [nitrogen, phosphorus, potassium, temperature, humidity, ph, rainfall],
        dtype=np.float64,
    )

    acc = np.zeros(n_classes, dtype=np.float64)
    for tree in trees:
        acc += np.array(_predict_tree_probs(tree, vec), dtype=np.float64)
    probs = acc / len(trees)

    ranked_indices = np.argsort(probs)[::-1]
    top_predictions = []
    for idx in ranked_indices[:3]:
        lbl = classes[int(idx)]
        top_predictions.append({
            "crop": lbl,
            "display_name": _display_crop_label(lbl),
            "probability_pct": round(float(probs[int(idx)]) * 100.0, 1),
        })

    selected_check = None
    if selected_crop:
        ds_label = FARMPULSE_TO_DATASET.get(selected_crop)
        if ds_label and ds_label in classes:
            cls_idx = classes.index(ds_label)
            rank_pos = int(np.where(ranked_indices == cls_idx)[0][0]) + 1
            selected_check = {
                "selected_crop": selected_crop,
                "in_dataset": True,
                "dataset_label": ds_label,
                "probability_pct": round(float(probs[cls_idx]) * 100.0, 1),
                "rank": rank_pos,
            }
        else:
            selected_check = {
                "selected_crop": selected_crop,
                "in_dataset": False,
                "dataset_label": None,
                "probability_pct": None,
                "rank": None,
                "note": f"{selected_crop} is not among the 22 classes in Crop_recommendation.csv; showing top matching dataset crops instead.",
            }

    return {
        "ready": True,
        "is_trained_ml": True,
        "model_type": meta["model_type"],
        "n_estimators": meta["n_estimators"],
        "dataset_rows": meta["total_rows"],
        "num_classes": meta["num_classes"],
        "test_accuracy_pct": round(meta["test_accuracy"] * 100.0, 2),
        "cv_accuracy_pct": round(meta["cv_5fold_accuracy"] * 100.0, 2),
        "top_predictions": top_predictions,
        "selected_crop_check": selected_check,
        "feature_importances": meta["feature_importances"],
        "input_features": {
            "N": round(float(nitrogen), 1),
            "P": round(float(phosphorus), 1),
            "K": round(float(potassium), 1),
            "temperature": round(float(temperature), 1),
            "humidity": round(float(humidity), 1),
            "ph": round(float(ph), 2),
            "rainfall": round(float(rainfall), 1),
        },
    }
