import React, { useEffect, useState } from 'react'
import { api } from '../api.js'
import { catStyle, scoreColor } from '../util.js'

export default function History({ onBack }) {
  const [sessions, setSessions] = useState(null)
  const [err, setErr] = useState(null)

  useEffect(() => {
    api.sessions().then(setSessions).catch((e) => setErr(e.message))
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
          const cat = catStyle(s.category)
          return (
            <div className="session-row" key={s.session_id}>
              <div className="row">
                <div className="dot-score" style={{ background: scoreColor(s.composite_score) + '22', color: scoreColor(s.composite_score) }}>
                  {Math.round(s.composite_score)}
                </div>
                <div>
                  <div style={{ fontWeight: 600 }}>{cat.label}</div>
                  <div className="meta">
                    {s.created_at.replace('T', ' ')} · {s.platform} · {s.mode} · {s.model_used}
                  </div>
                </div>
              </div>
              <a className="btn ghost" href={api.reportUrl(s.session_id)} target="_blank" rel="noreferrer">PDF</a>
            </div>
          )
        })}
      </div>
    </div>
  )
}
