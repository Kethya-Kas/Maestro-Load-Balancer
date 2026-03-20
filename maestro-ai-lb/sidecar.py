#!/usr/bin/env python3
"""
Maestro ML Sidecar — port 8090

Endpoints:
  POST /train    — train XGBoost candidate from CSV (min MIN_ROWS rows required)
  POST /compare  — champion vs candidate RMSE; promote candidate if better
  GET  /drift    — PSI-based drift detection; triggers retraining when PSI > threshold
  POST /predict  — single-sample latency prediction using champion model
  GET  /status   — current model state and last metric values

Background orchestration loop (every RETRAIN_INTERVAL seconds):
  check drift → if drifting: /train → /compare → promote or discard
"""

import json
import logging
import math
import os
import shutil
import threading
import time
import urllib.request
from pathlib import Path

import numpy as np
import pandas as pd
import xgboost as xgb
from flask import Flask, jsonify, request
from sklearn.metrics import mean_squared_error
from sklearn.model_selection import train_test_split

# ---------------------------------------------------------------------------
# Optional ONNX export (requires onnxmltools + skl2onnx)
# ---------------------------------------------------------------------------
try:
    from onnxmltools.convert import convert_xgboost
    from onnxmltools.utils import save_model as _save_onnx
    from skl2onnx.common.data_types import FloatTensorType

    ONNX_AVAILABLE = True
except ImportError:
    ONNX_AVAILABLE = False

# ---------------------------------------------------------------------------
# App & logging
# ---------------------------------------------------------------------------
app = Flask(__name__)

@app.after_request
def _cors(response):
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type"
    return response

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(message)s",
    datefmt="%Y-%m-%dT%H:%M:%S",
)
logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Config (all overridable via env vars)
# ---------------------------------------------------------------------------
CSV_PATH = os.getenv("CSV_PATH", "maestro_decisions.csv")
MODELS_DIR = Path(os.getenv("MODELS_DIR", "models"))
BALANCER_URL = os.getenv("BALANCER_URL", "http://localhost:8080")
MIN_ROWS = int(os.getenv("MIN_TRAIN_ROWS", "500"))
DRIFT_WINDOW = int(os.getenv("DRIFT_WINDOW", "200"))
PSI_THRESHOLD = float(os.getenv("PSI_THRESHOLD", "0.2"))
RETRAIN_INTERVAL = int(os.getenv("RETRAIN_INTERVAL", "60"))

FEATURES = ["cpu", "queue_depth", "memory", "storage"]
TARGET = "actual_latency_ms"

MODELS_DIR.mkdir(parents=True, exist_ok=True)

# ---------------------------------------------------------------------------
# In-memory champion
# ---------------------------------------------------------------------------
_champion: "xgb.XGBRegressor | None" = None
_champion_lock = threading.Lock()

_status: dict = {
    "champion_rmse": None,
    "last_train": None,
    "last_drift_check": None,
    "last_psi": None,
}

# Retrain event log (most recent first, capped at 50)
_retrain_events: list[dict] = []
_MAX_RETRAIN_EVENTS = 50

def _record_event(kind: str, promoted: bool, candidate_rmse: float,
                  champion_rmse: float | None, trigger: str = "auto") -> None:
    """Append a retrain/compare event to the in-memory log."""
    evt = {
        "timestamp": time.time(),
        "kind": kind,           # "compare"
        "trigger": trigger,     # "auto" or "manual"
        "promoted": promoted,
        "candidate_rmse": round(candidate_rmse, 2),
        "champion_rmse": round(champion_rmse, 2) if champion_rmse is not None else None,
    }
    _retrain_events.insert(0, evt)
    if len(_retrain_events) > _MAX_RETRAIN_EVENTS:
        _retrain_events.pop()

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _load_csv() -> "pd.DataFrame | None":
    try:
        df = pd.read_csv(CSV_PATH)
        df.columns = df.columns.str.strip()
        return df
    except FileNotFoundError:
        logger.warning("CSV not found: %s", CSV_PATH)
        return None
    except Exception as exc:
        logger.error("CSV read error: %s", exc)
        return None


def _load_model(path: Path) -> "xgb.XGBRegressor | None":
    if not path.exists():
        return None
    try:
        m = xgb.XGBRegressor()
        m.load_model(str(path))
        return m
    except Exception as exc:
        logger.error("Model load error (%s): %s", path, exc)
        return None


def _compute_psi(reference: np.ndarray, current: np.ndarray, n_bins: int = 10) -> float:
    """
    Population Stability Index between two 1-D distributions.

    PSI = sum( (A_i - E_i) * ln(A_i / E_i) )

    Conventional thresholds:
      < 0.10  — no significant shift
      0.10-0.20 — moderate shift, monitor
      > 0.20  — significant shift, retrain
    """
    eps = 1e-6
    bin_edges = np.percentile(reference, np.linspace(0, 100, n_bins + 1))
    bin_edges[0] -= eps
    bin_edges[-1] += eps

    ref_counts, _ = np.histogram(reference, bins=bin_edges)
    cur_counts, _ = np.histogram(current, bins=bin_edges)

    ref_pct = ref_counts / (ref_counts.sum() + eps)
    cur_pct = cur_counts / (cur_counts.sum() + eps)

    # Clip to avoid log(0)
    ref_pct = np.clip(ref_pct, eps, None)
    cur_pct = np.clip(cur_pct, eps, None)

    return float(np.sum((cur_pct - ref_pct) * np.log(cur_pct / ref_pct)))


def _export_onnx(model: "xgb.XGBRegressor", path: Path) -> None:
    """Export the champion to ONNX so the Go balancer can run Phase-B inference."""
    if not ONNX_AVAILABLE:
        logger.info("Skipping ONNX export (onnxmltools not installed)")
        return
    try:
        initial_types = [("float_input", FloatTensorType([None, len(FEATURES)]))]
        onnx_model = convert_xgboost(model, initial_types=initial_types)
        _save_onnx(onnx_model, str(path))
        logger.info("ONNX model exported to %s", path)
    except Exception as exc:
        logger.error("ONNX export failed: %s", exc)


def _notify_balancer_mode(mode: str) -> None:
    """Tell the Go balancer to switch modes via PUT /api/mode."""
    try:
        data = json.dumps({"mode": mode}).encode()
        req = urllib.request.Request(
            f"{BALANCER_URL}/api/mode",
            data=data,
            headers={"Content-Type": "application/json"},
            method="PUT",
        )
        urllib.request.urlopen(req, timeout=3)
        logger.info("Balancer mode set to: %s", mode)
    except Exception as exc:
        logger.warning("Failed to notify balancer of mode change: %s", exc)


# ---------------------------------------------------------------------------
# 4a — Training Pipeline
# ---------------------------------------------------------------------------

@app.route("/train", methods=["POST"])
def train():
    df = _load_csv()
    if df is None:
        return jsonify({"error": "CSV not found"}), 404

    if TARGET not in df.columns:
        return jsonify({"error": f"Missing column '{TARGET}'. Run in round-robin mode first to collect labels."}), 400

    df = df.dropna(subset=FEATURES + [TARGET])

    if len(df) < MIN_ROWS:
        return jsonify({"error": f"Need {MIN_ROWS} rows, have {len(df)}. Generate more traffic first."}), 400

    X = df[FEATURES].values.astype(np.float32)
    y = df[TARGET].values.astype(np.float32)
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

    model = xgb.XGBRegressor(
        n_estimators=300,
        max_depth=6,
        learning_rate=0.05,
        subsample=0.8,
        colsample_bytree=0.8,
        random_state=42,
        tree_method="hist",
        early_stopping_rounds=20,
    )
    model.fit(
        X_train, y_train,
        eval_set=[(X_test, y_test)],
        verbose=False,
    )

    rmse = math.sqrt(mean_squared_error(y_test, model.predict(X_test)))

    candidate_path = MODELS_DIR / "candidate.ubj"
    model.save_model(str(candidate_path))
    _status["last_train"] = time.time()

    logger.info("Candidate trained — RMSE=%.2fms, rows=%d, test_size=%d", rmse, len(df), len(X_test))
    return jsonify({"status": "trained", "rmse": rmse, "rows": len(df), "test_size": len(X_test)})


# ---------------------------------------------------------------------------
# 4b — Model Comparison (Champion vs. Challenger)
# ---------------------------------------------------------------------------

@app.route("/compare", methods=["POST"])
def compare():
    global _champion
    df = _load_csv()
    if df is None:
        return jsonify({"error": "CSV not found"}), 404

    if TARGET not in df.columns:
        return jsonify({"error": f"Missing column '{TARGET}'"}), 400

    df = df.dropna(subset=FEATURES + [TARGET])
    if len(df) < MIN_ROWS:
        return jsonify({"error": f"Not enough data ({len(df)} < {MIN_ROWS})"}), 400

    X = df[FEATURES].values.astype(np.float32)
    y = df[TARGET].values.astype(np.float32)
    _, X_test, _, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

    candidate_path = MODELS_DIR / "candidate.ubj"
    champion_path = MODELS_DIR / "champion.ubj"

    candidate = _load_model(candidate_path)
    if candidate is None:
        return jsonify({"error": "No candidate model found. Call /train first."}), 404

    candidate_rmse = math.sqrt(mean_squared_error(y_test, candidate.predict(X_test)))

    champion = _load_model(champion_path)
    champion_rmse = float("inf") if champion is None else math.sqrt(
        mean_squared_error(y_test, champion.predict(X_test))
    )

    result = {
        "candidate_rmse": candidate_rmse,
        "champion_rmse": champion_rmse if champion else None,
        "promoted": False,
    }

    if candidate_rmse < champion_rmse:
        # Promote candidate → champion
        shutil.copy2(str(candidate_path), str(champion_path))
        candidate_path.unlink(missing_ok=True)

        with _champion_lock:
            _champion = _load_model(champion_path)

        # Export ONNX for Phase-B Go inference
        _export_onnx(_champion, MODELS_DIR / "champion.onnx")

        _notify_balancer_mode("ai")

        _status["champion_rmse"] = candidate_rmse
        result["promoted"] = True
        trigger = request.args.get("trigger", "manual")
        _record_event("compare", True, candidate_rmse, champion_rmse, trigger)
        logger.info("Champion promoted: RMSE %.2f → %.2f ms", champion_rmse, candidate_rmse)
    else:
        candidate_path.unlink(missing_ok=True)
        trigger = request.args.get("trigger", "manual")
        _record_event("compare", False, candidate_rmse, champion_rmse, trigger)
        logger.info(
            "Candidate discarded: RMSE %.2f >= champion RMSE %.2f ms",
            candidate_rmse, champion_rmse,
        )

    return jsonify(result)


# ---------------------------------------------------------------------------
# 4c — Drift Detection (PSI primary, MAE diagnostic)
# ---------------------------------------------------------------------------

@app.route("/drift", methods=["GET"])
def drift():
    df = _load_csv()
    if df is None:
        return jsonify({"error": "CSV not found"}), 404

    if TARGET not in df.columns:
        return jsonify({
            "status": "no_labels",
            "drifting": False,
            "message": f"Column '{TARGET}' not present — run in round-robin mode first.",
        })

    df = df.dropna(subset=[TARGET])
    if len(df) < DRIFT_WINDOW * 2:
        return jsonify({
            "status": "insufficient_data",
            "rows": len(df),
            "needed": DRIFT_WINDOW * 2,
            "drifting": False,
        })

    reference = df[TARGET].values[:-DRIFT_WINDOW]
    recent = df[TARGET].values[-DRIFT_WINDOW:]

    psi = _compute_psi(reference, recent)

    # Secondary MAE diagnostic (predicted vs actual for the recent window)
    mae = None
    if "predicted_latency" in df.columns:
        recent_df = df.tail(DRIFT_WINDOW).dropna(subset=["predicted_latency", TARGET])
        if len(recent_df) > 0:
            mae = float(np.mean(np.abs(
                recent_df["predicted_latency"].values - recent_df[TARGET].values
            )))

    drifting = psi > PSI_THRESHOLD
    _status["last_drift_check"] = time.time()
    _status["last_psi"] = psi

    if drifting:
        logger.warning(
            "Drift detected! PSI=%.3f (threshold=%.2f). Retraining will be triggered.",
            psi, PSI_THRESHOLD,
        )

    return jsonify({
        "psi": psi,
        "mae_diagnostic": mae,
        "threshold": PSI_THRESHOLD,
        "drifting": drifting,
        "window": DRIFT_WINDOW,
        "reference_rows": len(reference),
        "recent_rows": len(recent),
    })


# ---------------------------------------------------------------------------
# Step 5 Phase A — Prediction endpoint
# ---------------------------------------------------------------------------

@app.route("/predict", methods=["POST"])
def predict():
    global _champion
    data = request.get_json(force=True) or {}
    try:
        features = np.array([[
            float(data.get("cpu", 0.0)),
            float(data.get("queue_depth", 0.0)),
            float(data.get("memory", 0.0)),
            float(data.get("storage", 0.0)),
        ]], dtype=np.float32)
    except (TypeError, ValueError) as exc:
        return jsonify({"error": f"Invalid input: {exc}"}), 400

    # Try in-memory champion first
    with _champion_lock:
        model = _champion

    # Load from disk if not in memory
    if model is None:
        loaded = _load_model(MODELS_DIR / "champion.ubj")
        if loaded is not None:
            with _champion_lock:
                _champion = loaded
            model = loaded

    if model is None:
        # Linear fallback: same formula as Go scoreBackend
        cpu, queue, mem, stor = features[0]
        fallback = 20.0 + cpu * 200 + queue * 10 + mem * 50 + stor * 30
        return jsonify({"predicted_latency": float(fallback), "source": "fallback"})

    predicted = float(model.predict(features)[0])
    return jsonify({"predicted_latency": predicted, "source": "champion"})


# ---------------------------------------------------------------------------
# Status
# ---------------------------------------------------------------------------

@app.route("/status", methods=["GET"])
def status():
    return jsonify({
        **_status,
        "champion_exists": (MODELS_DIR / "champion.ubj").exists(),
        "candidate_exists": (MODELS_DIR / "candidate.ubj").exists(),
        "onnx_champion_exists": (MODELS_DIR / "champion.onnx").exists(),
        "onnx_available": ONNX_AVAILABLE,
        "csv_path": CSV_PATH,
        "min_rows": MIN_ROWS,
        "psi_threshold": PSI_THRESHOLD,
        "drift_window": DRIFT_WINDOW,
    })


@app.route("/retrain-history", methods=["GET"])
def retrain_history():
    limit = request.args.get("limit", 20, type=int)
    total_retrains = len(_retrain_events)
    total_promotions = sum(1 for e in _retrain_events if e["promoted"])
    total_discards = total_retrains - total_promotions
    return jsonify({
        "events": _retrain_events[:limit],
        "total_retrains": total_retrains,
        "total_promotions": total_promotions,
        "total_discards": total_discards,
    })


# ---------------------------------------------------------------------------
# 4d — Orchestration Loop
# ---------------------------------------------------------------------------

def _orchestration_loop() -> None:
    """
    Background thread that runs every RETRAIN_INTERVAL seconds:
      1. Check drift (PSI).
      2. If drifting → call /train → call /compare → promote or discard.
    """
    logger.info("Orchestration loop started (interval=%ds, PSI_threshold=%.2f)", RETRAIN_INTERVAL, PSI_THRESHOLD)
    time.sleep(30)  # Initial warm-up delay so backends produce some data first

    while True:
        try:
            base = "http://localhost:8090"

            # 1. Drift check
            with urllib.request.urlopen(f"{base}/drift", timeout=10) as r:
                drift_result = json.loads(r.read())

            psi = drift_result.get("psi", 0.0)
            drifting = drift_result.get("drifting", False)
            logger.info("Orchestration drift check: PSI=%.3f, drifting=%s", psi, drifting)

            if drifting:
                logger.info("Drift detected — triggering train+compare pipeline")

                # 2. Train
                train_req = urllib.request.Request(
                    f"{base}/train",
                    data=b"{}",
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with urllib.request.urlopen(train_req, timeout=300) as r:
                    train_result = json.loads(r.read())
                logger.info("Train result: %s", train_result)

                if "error" not in train_result:
                    # 3. Compare (mark as auto-triggered)
                    cmp_req = urllib.request.Request(
                        f"{base}/compare?trigger=auto",
                        data=b"{}",
                        headers={"Content-Type": "application/json"},
                        method="POST",
                    )
                    with urllib.request.urlopen(cmp_req, timeout=30) as r:
                        cmp_result = json.loads(r.read())
                    logger.info("Compare result: %s", cmp_result)

        except Exception as exc:
            logger.error("Orchestration loop error: %s", exc)

        time.sleep(RETRAIN_INTERVAL)


threading.Thread(target=_orchestration_loop, daemon=True, name="orchestration").start()

# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    # Pre-load champion from disk if it exists
    champ_path = MODELS_DIR / "champion.ubj"
    if champ_path.exists():
        with _champion_lock:
            _champion = _load_model(champ_path)
        logger.info("Loaded champion model from %s", champ_path)

    app.run(host="0.0.0.0", port=8090, debug=False)
