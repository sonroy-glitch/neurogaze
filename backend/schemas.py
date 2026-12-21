"""Pydantic request/response models for the NeuroGaze API."""
from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field


class GazeSample(BaseModel):
    t: float = Field(..., description="Timestamp in seconds (monotonic or epoch).")
    x: float = Field(..., description="Normalised gaze x in [0, 1] (0.5 = screen centre).")
    y: float = Field(..., description="Normalised gaze y in [0, 1].")


class TaskEvent(BaseModel):
    type: str
    timestamp: Optional[float] = None
    t: Optional[float] = None
    position: Optional[list[float]] = None


class Trial(BaseModel):
    response_time: Optional[float] = None
    correct: Optional[bool] = None
    extra: dict = Field(default_factory=dict)


class TaskPayload(BaseModel):
    gaze: list[GazeSample] = Field(default_factory=list)
    events: list[TaskEvent] = Field(default_factory=list)
    trials: list[Trial] = Field(default_factory=list)


class ScoreRequest(BaseModel):
    """A full screening session's raw task data, ready for scoring."""
    mode: str = Field("live", description="'live' (real gaze) or 'demo' (simulated).")
    adhd_mode: bool = Field(False, description="Demo-only flag: simulate ADHD-like gaze.")
    platform: str = Field("web", description="'web' or 'mobile'.")
    tasks: dict[str, TaskPayload] = Field(default_factory=dict)

    def tasks_json(self) -> dict:
        return {k: v.model_dump() for k, v in self.tasks.items()}


class FeatureInsightOut(BaseModel):
    name: str
    value: float
    z_score: float
    interpretation: str


class RiskScoreOut(BaseModel):
    composite_score: float
    category: str
    confidence: float
    model_used: str
    n_valid_features: int
    feature_insights: list[FeatureInsightOut]


class ScoreResponse(BaseModel):
    session_id: str
    created_at: str
    mode: str
    platform: str
    features: dict[str, Optional[float]]
    risk: RiskScoreOut


class SessionSummary(BaseModel):
    session_id: str
    created_at: str
    mode: str
    platform: str
    composite_score: float
    category: str
    model_used: str
