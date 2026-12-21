"""Server-side simulated session generator.

Mirrors the front-end demo mode: produces a full task payload (gaze streams,
events, trial outcomes) for a 'control' or 'adhd' profile so the whole pipeline
can be exercised without a camera. Used by the /api/demo endpoint and tests.
"""
from __future__ import annotations

import math
import random


def _rand_walk(n, noise, cx=0.5, cy=0.5, clamp=True):
    x, y = cx, cy
    out = []
    for i in range(n):
        x += random.uniform(-noise, noise)
        y += random.uniform(-noise, noise)
        if clamp:
            x = min(1.0, max(0.0, x))
            y = min(1.0, max(0.0, y))
        out.append({"t": i / 30.0, "x": x, "y": y})
    return out


def generate(profile: str = "control") -> dict:
    """Return a ScoreRequest-shaped dict for the given profile."""
    adhd = profile == "adhd"
    noise = 0.06 if adhd else 0.015

    # fixation: gaze around centre
    fixation_gaze = _rand_walk(300, noise)

    # prosaccade: 20 trials, reaction times (ADHD = slower + more variable)
    pro_trials = []
    for i in range(20):
        base = 0.35 if adhd else 0.25
        rt = max(0.08, random.gauss(base, 0.14 if adhd else 0.05))
        correct = random.random() > (0.15 if adhd else 0.03)
        pro_trials.append(
            {"response_time": rt if correct else None, "correct": correct, "extra": {}}
        )

    # antisaccade: 20 trials, inhibitory errors (ADHD = more)
    anti_trials = []
    for i in range(20):
        correct = random.random() > (0.42 if adhd else 0.14)
        rt = max(0.1, random.gauss(0.42 if adhd else 0.32, 0.12 if adhd else 0.05))
        anti_trials.append(
            {"response_time": rt if correct else None, "correct": correct, "extra": {}}
        )

    # pursuit: follow a circular target; ADHD tracks it worse
    pursuit_gaze, pursuit_events = [], []
    n = 300
    radius = 0.35
    lag = 0.35 if adhd else 0.12
    for i in range(n):
        t = i / 30.0
        angle = 2 * math.pi * t / 5.0
        tx = 0.5 + radius * math.cos(angle)
        ty = 0.5 + radius * math.sin(angle)
        pursuit_events.append({"type": "target_pos", "t": t, "position": [tx, ty]})
        # gaze = target + lag/jitter
        gx = tx + random.uniform(-lag, lag)
        gy = ty + random.uniform(-lag, lag)
        pursuit_gaze.append({"t": t, "x": min(1.0, max(0.0, gx)), "y": min(1.0, max(0.0, gy))})

    # distractor: 20 trials, dwell ratio on distractors (ADHD = higher)
    dist_trials = []
    for i in range(20):
        ratio = min(1.0, max(0.0, random.gauss(0.45 if adhd else 0.18, 0.12)))
        dist_trials.append({"response_time": None, "correct": None, "extra": {"distractor_ratio": ratio}})

    return {
        "mode": "demo",
        "adhd_mode": adhd,
        "platform": "backend",
        "tasks": {
            "fixation": {"gaze": fixation_gaze, "events": [], "trials": []},
            "prosaccade": {"gaze": [], "events": [], "trials": pro_trials},
            "antisaccade": {"gaze": [], "events": [], "trials": anti_trials},
            "pursuit": {"gaze": pursuit_gaze, "events": pursuit_events, "trials": []},
            "distractor": {"gaze": [], "events": [], "trials": dist_trials},
        },
    }
