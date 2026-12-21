import React, { useState } from 'react'

export default function Welcome({ mlLoaded, onStart }) {
  const [mode, setMode] = useState('live')
  const [adhd, setAdhd] = useState(false)
  const [auto, setAuto] = useState(true)

  return (
    <div className="wrap">
      <div className="card">
        <h1>Attention Screening</h1>
        <p className="lead">
          A five-task eye-tracking session (~3–4 minutes) that measures seven attention
          biomarkers — fixation stability, saccadic control, reaction-time variability,
          distractibility and smooth-pursuit tracking — and combines them into a single
          screening score.
        </p>
      </div>

      <div className="card">
        <h2>Choose a mode</h2>
        <div className="modes">
          <div className={`mode ${mode === 'live' ? 'active' : ''}`} onClick={() => setMode('live')}>
            <h3>🎥 Live webcam</h3>
            <p>EyeTrax uses webcam frames sent to the NeuroGaze server for live gaze
              tracking. Includes a nine-point calibration. Works best in a well-lit room.</p>
          </div>
          <div className={`mode ${mode === 'demo' ? 'active' : ''}`} onClick={() => setMode('demo')}>
            <h3>🧪 Demo (simulated)</h3>
            <p>No camera needed. Runs the full flow with simulated gaze — great for trying
              the experience and seeing how scoring works.</p>
          </div>
        </div>

        {mode === 'demo' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label className="toggle">
              <input type="checkbox" checked={adhd} onChange={(e) => setAdhd(e.target.checked)} />
              Simulate ADHD-like gaze patterns
            </label>
            <label className="toggle">
              <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
              Auto-run (advance through all tasks hands-free)
            </label>
          </div>
        )}

        <div className="row" style={{ marginTop: 20 }}>
          <button className="btn" onClick={() => onStart({ mode, adhd, auto: mode === 'demo' && auto })}>
            Start session →
          </button>
          <span className="tag">{mlLoaded ? 'ML ensemble active' : 'Rule-based scoring'}</span>
        </div>
      </div>

      <div className="disclaimer">
        This is an automated screening prototype and <strong>not a medical device or a
        diagnosis</strong>. Results are illustrative. Consult a licensed clinician for any
        evaluation of attention or ADHD.
      </div>
    </div>
  )
}
