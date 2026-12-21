import React from 'react'
import { api } from '../api.js'
import { catStyle, scoreColor, FEATURE_LABEL } from '../util.js'

function Zbar({ z }) {
  // map z in [-3, 3] to a centered bar
  const clamped = Math.max(-3, Math.min(3, z || 0))
  const pct = ((clamped + 3) / 6) * 100
  const color = Math.abs(clamped) > 1 ? '#ff8a3d' : '#35c26b'
  const left = Math.min(50, pct)
  const width = Math.abs(pct - 50)
  return (
    <div className="zbar">
      <i style={{ left: `${left}%`, width: `${width}%`, background: color }} />
      <i style={{ left: '50%', width: '1px', background: '#4a577a' }} />
    </div>
  )
}

export default function Results({ result, onRestart, onHistory }) {
  const { risk, features, session_id, mode } = result
  const cat = catStyle(risk.category)
  const color = scoreColor(risk.composite_score)

  return (
    <div className="wrap">
      <div className="card">
        <div className="score-hero">
          <div
            className="gauge"
            style={{ background: `conic-gradient(${color} ${risk.composite_score * 3.6}deg, #1b2338 0deg)` }}
          >
            <div style={{ position: 'absolute', inset: 10, borderRadius: '50%', background: 'var(--panel)', display: 'grid', placeItems: 'center' }}>
              <div className="center-col">
                <div className="val">{Math.round(risk.composite_score)}</div>
                <div className="of">/ 100</div>
              </div>
            </div>
          </div>
          <div>
            <h1 style={{ marginBottom: 10 }}>Screening result</h1>
            <span className="cat-badge" style={{ background: cat.color + '22', color: cat.color, border: `1px solid ${cat.color}55` }}>
              {cat.label}
            </span>
            <p className="lead" style={{ marginTop: 12 }}>
              {risk.n_valid_features}/7 biomarkers measured ·{' '}
              {risk.model_used === 'ensemble' ? 'ML ensemble' : 'rule-based'} scoring ·{' '}
              {mode === 'demo' ? 'demo session' : 'live session'}
            </p>
          </div>
        </div>
      </div>

      <div className="card">
        <h2>Biomarker breakdown</h2>
        <table className="feat-table">
          <thead>
            <tr><th>Biomarker</th><th>Value</th><th>Deviation (z)</th><th></th></tr>
          </thead>
          <tbody>
            {risk.feature_insights.map((ins) => (
              <tr key={ins.name}>
                <td>{FEATURE_LABEL[ins.name] || ins.name}</td>
                <td>{features[ins.name] == null ? '—' : Number(ins.value).toFixed(3)}</td>
                <td>{ins.z_score.toFixed(2)}</td>
                <td><Zbar z={ins.z_score} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <div className="row">
          <a className="btn" href={api.reportUrl(session_id)} target="_blank" rel="noreferrer">
            ⬇ Download PDF report
          </a>
          <button className="btn secondary" onClick={onRestart}>New session</button>
          <button className="btn ghost" onClick={onHistory}>View history</button>
        </div>
      </div>

      <div className="disclaimer">
        Not a diagnosis. On the current small training set the ML ensemble is illustrative —
        see the project notes on model limitations. Consult a licensed clinician for evaluation.
      </div>
    </div>
  )
}
