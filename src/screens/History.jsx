import React, { useEffect, useState } from 'react'
import { listSessions } from '../session/history.js'
import { catStyle, scoreColor } from '../util.js'
import ReportButton from './ReportButton.jsx'

export default function History({ onBack }) {
  const [sessions, setSessions] = useState(null)
  const [err, setErr] = useState(null)

  useEffect(() => {
    try {
      setSessions(listSessions())
    } catch {
      setErr('Browser storage is unavailable.')
    }
  }, [])

  return (
    <div className="wrap">
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h1 style={{ margin: 0 }}>Session history</h1>
          <button className="btn ghost" onClick={onBack}>← Back</button>
        </div>
      </div>

      {err && <div className="err card">Could not load sessions: {err}</div>}
      {!sessions && !err && <div className="spinner" />}

      {sessions && sessions.length === 0 && (
        <div className="card lead">No sessions yet. Run a screening to see it here.</div>
      )}

      <div className="sessions-list">
        {sessions?.map((s) => {
          const cat = catStyle(s.risk.category)
          const score = s.risk.composite_score
          return (
            <div className="session-row" key={s.session_id}>
              <div className="row">
                <div className="dot-score" style={{ background: scoreColor(score) + '22', color: scoreColor(score) }}>
                  {Math.round(score)}
                </div>
                <div>
                  <div style={{ fontWeight: 600 }}>{cat.label}</div>
                  <div className="meta">
                    {new Date(s.created_at).toLocaleString()} · {s.mode}
                  </div>
                </div>
              </div>
              <ReportButton className="btn ghost" session={s}>PDF</ReportButton>
            </div>
          )
        })}
      </div>
    </div>
  )
}
