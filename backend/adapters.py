"""Build the objects the existing pipeline expects from a plain-JSON session payload.

The web/mobile front-ends run the 5 cognitive tasks in the browser/device and send
per-task results as JSON. This module wraps the JSON in lightweight adapters that expose
the attributes the feature extractor and classifier
read (``gaze_data.points``, ``gaze_data.screen_x``, ``.events``, ``trials[].correct``,
``trials[].response_time``, ``trials[].extra``).
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Optional

import numpy as np


@dataclass
class _GazePoint:
    timestamp: float
    screen_x: float
    screen_y: float


class _GazeData:
    """Duck-types src.gaze.tracker.GazeData for the fields FeatureExtractor reads."""

    def __init__(self, task_name: str, gaze: list, events: list):
        self.task_name = task_name
        self.points = [
            _GazePoint(
                timestamp=float(g.get("t", i)),
                screen_x=float(g["x"]),
                screen_y=float(g["y"]),
            )
            for i, g in enumerate(gaze or [])
        ]
        # normalise events to the shape the extractor's pursuit path expects:
        #   {"type": "target_pos", "timestamp": <float>, "position": (x, y)}
        self.events = []
        for e in events or []:
            ev = dict(e)
            if ev.get("timestamp") is None:
                ev["timestamp"] = ev.get("t", 0.0)
            if "position" in ev and ev["position"] is not None:
                ev["position"] = tuple(ev["position"])
            self.events.append(ev)

    @property
    def screen_x(self):
        return np.array([p.screen_x for p in self.points])

    @property
    def screen_y(self):
        return np.array([p.screen_y for p in self.points])


@dataclass
class _Trial:
    response_time: Optional[float] = None
    correct: Optional[bool] = None
    extra: dict = field(default_factory=dict)


class _TaskResult:
    """Duck-types src.tasks.base.TaskResult for FeatureExtractor."""

    def __init__(self, task_name: str, payload: dict):
        payload = payload or {}
        self.task_name = task_name
        self.trials = [
            _Trial(
                response_time=t.get("response_time"),
                correct=t.get("correct"),
                extra=t.get("extra", {}) or {},
            )
            for t in payload.get("trials", [])
        ]
        self.gaze_data = _GazeData(
            task_name,
            payload.get("gaze", []),
            payload.get("events", []),
        )


TASK_NAMES = ["fixation", "prosaccade", "antisaccade", "pursuit", "distractor"]


def build_task_results(tasks_payload: dict) -> dict:
    """Turn ``{"fixation": {...}, ...}`` JSON into the ``task_results`` dict
    ``FeatureExtractor.compute`` consumes. Missing tasks become ``None`` so the
    extractor emits NaN for their biomarkers (exactly like a skipped live task)."""
    results = {}
    for name in TASK_NAMES:
        payload = (tasks_payload or {}).get(name)
        results[name] = _TaskResult(name, payload) if payload is not None else None
    return results
