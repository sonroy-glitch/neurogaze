"""NeuroGaze REST API — wraps the existing screening pipeline for web + mobile.

Run both the API and Next.js from the web-next directory with `npm run dev`.
"""
from __future__ import annotations

import io
import math
import os
import time
from pathlib import Path

import yaml
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from backend import demo, gaze, store
from backend.adapters import build_task_results
from backend.classifier import AttentionClassifier, RiskScore, FeatureInsight
from backend.features import FeatureExtractor
from backend.report import export_pdf
from backend.schemas import (
    ScoreRequest,
    ScoreResponse,
    RiskScoreOut,
    FeatureInsightOut,
    SessionSummary,
)

DEFAULT_CONFIG_PATH = Path(__file__).resolve().with_name("config.yaml")
CONFIG_PATH = Path(os.environ.get("NEUROGAZE_CONFIG", DEFAULT_CONFIG_PATH)).resolve()

app = FastAPI(title="NeuroGaze API", version="1.0.0")
app.include_router(gaze.router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # prototype: allow all origins
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

_extractor = FeatureExtractor()


def _load_cfg() -> dict:
    with CONFIG_PATH.open() as f:
        config = yaml.safe_load(f)
    model = config.setdefault("model", {})
    model["dir"] = CONFIG_PATH.parent / model.get("dir", "data/models")
    return config


# Initialised eagerly at import so both `uvicorn` and FastAPI's TestClient see a
# ready app (no startup-event ordering to worry about).
_cfg: dict = _load_cfg()
_classifier: AttentionClassifier = AttentionClassifier(_cfg)
store.init_db()


# ---------------------------------------------------------------- helpers ----

def _nan_to_none(v):
    try:
        return None if (v is None or math.isnan(v)) else float(v)
    except (TypeError, ValueError):
        return v


def _risk_to_out(risk: RiskScore) -> RiskScoreOut:
    return RiskScoreOut(
        composite_score=round(float(risk.composite_score), 2),
        category=risk.category,
        confidence=round(float(risk.confidence), 3),
        model_used=risk.model_used,
        n_valid_features=risk.n_valid_features,
        feature_insights=[
            FeatureInsightOut(
                name=ins.name,
                value=_nan_to_none(ins.value) if not math.isnan(ins.value) else 0.0,
                z_score=0.0 if math.isnan(ins.z_score) else round(float(ins.z_score), 3),
                interpretation=ins.interpretation,
            )
            for ins in risk.feature_insights
        ],
    )


def _score_payload(req: ScoreRequest) -> ScoreResponse:
    task_results = build_task_results(req.tasks_json())
    features = _extractor.compute(task_results)
    risk = _classifier.classify(features)

    session_id = time.strftime("%Y%m%d_%H%M%S") + f"_{int(time.time() * 1000) % 1000:03d}"
    created_at = time.strftime("%Y-%m-%dT%H:%M:%S")

    features_out = {
        "fixation_drift_rms": _nan_to_none(features.fixation_drift_rms),
        "gaze_dispersion": _nan_to_none(features.gaze_dispersion),
        "inhibitory_error_rate": _nan_to_none(features.inhibitory_error_rate),
        "prosaccade_latency_cv": _nan_to_none(features.prosaccade_latency_cv),
        "rtv_score": _nan_to_none(features.rtv_score),
        "distractor_ratio": _nan_to_none(features.distractor_ratio),
        "tracking_error_rms": _nan_to_none(features.tracking_error_rms),
    }
    risk_out = _risk_to_out(risk)

    resp = ScoreResponse(
        session_id=session_id,
        created_at=created_at,
        mode=req.mode,
        platform=req.platform,
        features=features_out,
        risk=risk_out,
    )

    store.save_session(
        {
            "session_id": session_id,
            "created_at": created_at,
            "mode": req.mode,
            "platform": req.platform,
            "composite_score": risk_out.composite_score,
            "category": risk_out.category,
            "model_used": risk_out.model_used,
            "features": features_out,
            "risk": risk_out.model_dump(),
        }
    )
    return resp


def _rebuild_risk(risk_json: dict) -> RiskScore:
    """Reconstruct a RiskScore (for PDF export) from stored JSON."""
    insights = [
        FeatureInsight(
            name=i["name"],
            value=float(i["value"]),
            z_score=float(i["z_score"]),
            interpretation=i["interpretation"],
        )
        for i in risk_json["feature_insights"]
    ]
    return RiskScore(
        composite_score=float(risk_json["composite_score"]),
        category=risk_json["category"],
        confidence=float(risk_json["confidence"]),
        feature_insights=insights,
        model_used=risk_json["model_used"],
        n_valid_features=int(risk_json["n_valid_features"]),
    )


# ------------------------------------------------------------- endpoints ----

@app.get("/api/health")
def health():
    return {"status": "ok", "ml_loaded": _classifier is not None and _classifier.svm_model is not None}


@app.get("/api/config")
def get_config():
    """Task parameters + risk thresholds + normative stats the front-ends need."""
    return {
        "tasks": _cfg["tasks"],
        "gaze": _cfg["gaze"],
        "risk": _cfg["risk"],
        "normative": _cfg["normative"],
        "biomarkers": [
            "fixation_drift_rms",
            "gaze_dispersion",
            "inhibitory_error_rate",
            "prosaccade_latency_cv",
            "rtv_score",
            "distractor_ratio",
            "tracking_error_rms",
        ],
    }


@app.post("/api/score", response_model=ScoreResponse)
def score(req: ScoreRequest):
    return _score_payload(req)


@app.post("/api/demo/{profile}", response_model=ScoreResponse)
def demo_score(profile: str, platform: str = "web"):
    if profile not in ("control", "adhd"):
        raise HTTPException(400, "profile must be 'control' or 'adhd'")
    payload = demo.generate(profile)
    payload["platform"] = platform
    return _score_payload(ScoreRequest(**payload))


@app.get("/api/sessions", response_model=list[SessionSummary])
def sessions():
    return [
        SessionSummary(
            session_id=r["session_id"],
            created_at=r["created_at"],
            mode=r["mode"],
            platform=r["platform"],
            composite_score=r["composite_score"],
            category=r["category"],
            model_used=r["model_used"],
        )
        for r in store.list_sessions()
    ]


@app.get("/api/sessions/{session_id}")
def session_detail(session_id: str):
    row = store.get_session(session_id)
    if row is None:
        raise HTTPException(404, "session not found")
    return row


@app.get("/api/sessions/{session_id}/report.pdf")
def session_report(session_id: str):
    row = store.get_session(session_id)
    if row is None:
        raise HTTPException(404, "session not found")

    risk = _rebuild_risk(row["risk"])
    report_path = store.DATA_DIR / "sessions" / f"{session_id}_report.pdf"
    report_path.parent.mkdir(parents=True, exist_ok=True)
    export_pdf(risk, session_id, str(report_path))
    return StreamingResponse(
        io.BytesIO(report_path.read_bytes()),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{session_id}_report.pdf"'},
    )
