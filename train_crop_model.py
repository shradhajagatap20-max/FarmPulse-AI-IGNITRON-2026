"""
Train a real Gini-impurity Random Forest classifier (NumPy) on
data/Crop_recommendation.csv (2,200 rows, 22 crops, 7 soil+weather features).

Saves:
- models/crop_rf_model.json (trained decision tree ensemble weights)
- models/crop_model_meta.json (dataset provenance, held-out & CV metrics, feature importances)
"""

from __future__ import annotations

import csv
from datetime import datetime, timezone
import json
from pathlib import Path

import numpy as np

BASE_DIR = Path(__file__).resolve().parent
CSV_PATH = BASE_DIR / "data" / "Crop_recommendation.csv"
MODELS_DIR = BASE_DIR / "models"
MODEL_PATH = MODELS_DIR / "crop_rf_model.json"
META_PATH = MODELS_DIR / "crop_model_meta.json"

FEATURE_NAMES = ["N", "P", "K", "temperature", "humidity", "ph", "rainfall"]


def _gini_impurity(counts: np.ndarray, total: int) -> float:
    if total == 0:
        return 0.0
    probs = counts / total
    return float(1.0 - np.sum(probs * probs))


def _fit_tree(
    X: np.ndarray,
    y: np.ndarray,
    n_classes: int,
    rng: np.random.Generator,
    max_depth: int = 12,
    min_samples_split: int = 4,
    max_features: int = 3,
    importances_acc: np.ndarray | None = None,
) -> dict:
    n_samples, n_features = X.shape
    counts = np.bincount(y, minlength=n_classes)
    majority = int(np.argmax(counts))
    parent_gini = _gini_impurity(counts, n_samples)

    if max_depth <= 0 or n_samples < min_samples_split or parent_gini == 0.0:
        probs = (counts / max(1, n_samples)).round(5).tolist()
        return {"leaf": True, "pred": majority, "probs": probs}

    feat_indices = rng.choice(n_features, size=min(max_features, n_features), replace=False)
    best_gain = 0.0
    best_feat = -1
    best_thresh = 0.0
    best_left_mask = None

    for feat in feat_indices:
        col = X[:, feat]
        order = np.argsort(col)
        col_sorted = col[order]
        y_sorted = y[order]

        # Precompute cumulative class counts for O(N) threshold scan
        left_counts = np.zeros(n_classes, dtype=np.int64)
        right_counts = counts.copy()

        for i in range(n_samples - 1):
            c = y_sorted[i]
            left_counts[c] += 1
            right_counts[c] -= 1

            # Only split between distinct feature values
            if col_sorted[i] == col_sorted[i + 1]:
                continue

            left_n = i + 1
            right_n = n_samples - left_n
            if left_n < 2 or right_n < 2:
                continue

            g_left = _gini_impurity(left_counts, left_n)
            g_right = _gini_impurity(right_counts, right_n)
            weighted = (left_n / n_samples) * g_left + (right_n / n_samples) * g_right
            gain = parent_gini - weighted

            if gain > best_gain:
                best_gain = gain
                best_feat = int(feat)
                best_thresh = float((col_sorted[i] + col_sorted[i + 1]) * 0.5)

    if best_feat == -1 or best_gain <= 1e-9:
        probs = (counts / max(1, n_samples)).round(5).tolist()
        return {"leaf": True, "pred": majority, "probs": probs}

    if importances_acc is not None:
        importances_acc[best_feat] += best_gain * n_samples

    best_left_mask = X[:, best_feat] <= best_thresh
    right_mask = ~best_left_mask

    return {
        "leaf": False,
        "feature": best_feat,
        "threshold": round(best_thresh, 6),
        "left": _fit_tree(
            X[best_left_mask], y[best_left_mask], n_classes, rng,
            max_depth - 1, min_samples_split, max_features, importances_acc
        ),
        "right": _fit_tree(
            X[right_mask], y[right_mask], n_classes, rng,
            max_depth - 1, min_samples_split, max_features, importances_acc
        ),
    }


def _predict_tree_probs(node: dict, row: np.ndarray) -> list[float]:
    while not node["leaf"]:
        if row[node["feature"]] <= node["threshold"]:
            node = node["left"]
        else:
            node = node["right"]
    return node["probs"]


def fit_random_forest(
    X: np.ndarray,
    y: np.ndarray,
    n_classes: int,
    n_trees: int = 60,
    seed: int = 42,
) -> tuple[list[dict], np.ndarray]:
    rng = np.random.default_rng(seed)
    n_samples, n_features = X.shape
    importances_acc = np.zeros(n_features, dtype=np.float64)
    trees = []

    for _ in range(n_trees):
        boot_idx = rng.integers(0, n_samples, size=n_samples)
        tree = _fit_tree(
            X[boot_idx],
            y[boot_idx],
            n_classes,
            rng,
            max_depth=12,
            min_samples_split=4,
            max_features=3,
            importances_acc=importances_acc,
        )
        trees.append(tree)

    total_imp = float(np.sum(importances_acc))
    norm_imp = (importances_acc / total_imp) if total_imp > 0 else np.ones(n_features) / n_features
    return trees, norm_imp


def predict_forest_proba(trees: list[dict], X: np.ndarray, n_classes: int) -> np.ndarray:
    probs = np.zeros((X.shape[0], n_classes), dtype=np.float64)
    for i in range(X.shape[0]):
        row = X[i]
        acc = np.zeros(n_classes, dtype=np.float64)
        for tree in trees:
            acc += np.array(_predict_tree_probs(tree, row), dtype=np.float64)
        probs[i] = acc / len(trees)
    return probs


def stratified_split(X: np.ndarray, y: np.ndarray, test_ratio: float = 0.2, seed: int = 42):
    rng = np.random.default_rng(seed)
    train_idx = []
    test_idx = []
    for cls in np.unique(y):
        idx = np.where(y == cls)[0]
        rng.shuffle(idx)
        n_test = max(1, int(round(len(idx) * test_ratio)))
        test_idx.extend(idx[:n_test])
        train_idx.extend(idx[n_test:])
    return np.array(train_idx), np.array(test_idx)


def stratified_kfold(y: np.ndarray, k: int = 5, seed: int = 42) -> list[tuple[np.ndarray, np.ndarray]]:
    rng = np.random.default_rng(seed)
    folds: list[list[int]] = [[] for _ in range(k)]
    for cls in np.unique(y):
        idx = np.where(y == cls)[0]
        rng.shuffle(idx)
        for i, item in enumerate(idx):
            folds[i % k].append(int(item))
    splits = []
    all_idx = set(range(len(y)))
    for i in range(k):
        val = np.array(folds[i], dtype=np.int64)
        tr = np.array(sorted(all_idx - set(folds[i])), dtype=np.int64)
        splits.append((tr, val))
    return splits


def macro_f1_score(y_true: np.ndarray, y_pred: np.ndarray, n_classes: int) -> float:
    f1s = []
    for c in range(n_classes):
        tp = int(np.sum((y_true == c) & (y_pred == c)))
        fp = int(np.sum((y_true != c) & (y_pred == c)))
        fn = int(np.sum((y_true == c) & (y_pred != c)))
        denom = (2 * tp + fp + fn)
        f1s.append((2.0 * tp / denom) if denom > 0 else 0.0)
    return float(np.mean(f1s))


def main():
    if not CSV_PATH.is_file():
        raise FileNotFoundError(f"Dataset not found at {CSV_PATH}")

    X_rows = []
    raw_labels = []
    with open(CSV_PATH, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            X_rows.append([float(row[col]) for col in FEATURE_NAMES])
            raw_labels.append(row["label"].strip())

    classes = sorted(set(raw_labels))
    class_to_idx = {c: i for i, c in enumerate(classes)}
    X = np.array(X_rows, dtype=np.float64)
    y = np.array([class_to_idx[lbl] for lbl in raw_labels], dtype=np.int64)
    n_classes = len(classes)

    # 1. Held-out 80/20 stratified evaluation
    tr_idx, te_idx = stratified_split(X, y, test_ratio=0.20, seed=42)
    eval_trees, _ = fit_random_forest(X[tr_idx], y[tr_idx], n_classes, n_trees=60, seed=42)
    te_probs = predict_forest_proba(eval_trees, X[te_idx], n_classes)
    te_pred = np.argmax(te_probs, axis=1)
    test_acc = float(np.mean(te_pred == y[te_idx]))
    macro_f1 = macro_f1_score(y[te_idx], te_pred, n_classes)

    # 2. 5-fold stratified cross-validation
    cv_accs = []
    for fold_i, (ftr, fval) in enumerate(stratified_kfold(y, k=5, seed=42)):
        ftrees, _ = fit_random_forest(X[ftr], y[ftr], n_classes, n_trees=40, seed=100 + fold_i)
        fprobs = predict_forest_proba(ftrees, X[fval], n_classes)
        fpred = np.argmax(fprobs, axis=1)
        cv_accs.append(float(np.mean(fpred == y[fval])))

    # 3. Fit final production ensemble on full dataset
    final_trees, norm_imp = fit_random_forest(X, y, n_classes, n_trees=60, seed=42)

    importances = {
        feat: round(float(imp), 4)
        for feat, imp in sorted(zip(FEATURE_NAMES, norm_imp), key=lambda p: p[1], reverse=True)
    }

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    MODEL_PATH.write_text(
        json.dumps({
            "classes": classes,
            "features": FEATURE_NAMES,
            "trees": final_trees,
        }),
        encoding="utf-8",
    )

    meta = {
        "model_type": "RandomForestClassifier (NumPy Gini Ensemble)",
        "n_estimators": len(final_trees),
        "dataset_file": "data/Crop_recommendation.csv",
        "dataset_source": "Crop Recommendation Dataset (N, P, K, temperature, humidity, ph, rainfall -> 22 crops)",
        "total_rows": int(len(y)),
        "train_rows": int(len(tr_idx)),
        "test_rows": int(len(te_idx)),
        "num_classes": n_classes,
        "classes": classes,
        "features": FEATURE_NAMES,
        "test_accuracy": round(test_acc, 4),
        "macro_f1": round(macro_f1, 4),
        "cv_5fold_accuracy": round(float(np.mean(cv_accs)), 4),
        "cv_5fold_std": round(float(np.std(cv_accs)), 4),
        "feature_importances": importances,
        "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    META_PATH.write_text(json.dumps(meta, indent=2), encoding="utf-8")

    print("Trained RandomForest model saved to:", MODEL_PATH)
    print(f"Dataset: {meta['total_rows']} rows | {meta['num_classes']} crops")
    print(f"Held-out Test Accuracy: {meta['test_accuracy']*100:.2f}% | Macro F1: {meta['macro_f1']:.4f}")
    print(f"5-Fold CV Accuracy: {meta['cv_5fold_accuracy']*100:.2f}% (+/- {meta['cv_5fold_std']*100:.2f}%)")
    print("Feature Importances:", importances)


if __name__ == "__main__":
    main()
