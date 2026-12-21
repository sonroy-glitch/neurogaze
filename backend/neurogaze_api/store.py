"""Tiny SQLite-backed session store (no accounts — prototype scope)."""
from __future__ import annotations

import json
import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path

from .runtime import ON_VERCEL, TEMP_DATA_DIR

DEFAULT_DATA_DIR = TEMP_DATA_DIR if ON_VERCEL else Path(__file__).resolve().parents[2] / "data"
DEFAULT_DB_PATH = DEFAULT_DATA_DIR / "neurogaze.db"
DB_PATH = Path(os.environ.get("NEUROGAZE_DB", DEFAULT_DB_PATH)).resolve()
DATA_DIR = DB_PATH.parent


def _connect():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with _connect() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS sessions (
                session_id      TEXT PRIMARY KEY,
                created_at      TEXT NOT NULL,
                mode            TEXT NOT NULL,
                platform        TEXT NOT NULL,
                composite_score REAL NOT NULL,
                category        TEXT NOT NULL,
                model_used      TEXT NOT NULL,
                features_json   TEXT NOT NULL,
                risk_json       TEXT NOT NULL
            )
            """
        )
        conn.commit()


@contextmanager
def _cursor():
    conn = _connect()
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def save_session(row: dict):
    with _cursor() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO sessions
            (session_id, created_at, mode, platform, composite_score,
             category, model_used, features_json, risk_json)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                row["session_id"],
                row["created_at"],
                row["mode"],
                row["platform"],
                row["composite_score"],
                row["category"],
                row["model_used"],
                json.dumps(row["features"]),
                json.dumps(row["risk"]),
            ),
        )


def list_sessions(limit: int = 100) -> list[dict]:
    with _cursor() as conn:
        rows = conn.execute(
            "SELECT * FROM sessions ORDER BY created_at DESC LIMIT ?", (limit,)
        ).fetchall()
    return [dict(r) for r in rows]


def get_session(session_id: str) -> dict | None:
    with _cursor() as conn:
        row = conn.execute(
            "SELECT * FROM sessions WHERE session_id = ?", (session_id,)
        ).fetchone()
    if row is None:
        return None
    d = dict(row)
    d["features"] = json.loads(d.pop("features_json"))
    d["risk"] = json.loads(d.pop("risk_json"))
    return d
