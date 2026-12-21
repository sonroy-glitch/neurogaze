'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { GazeEngine } from './gaze/GazeEngine.js'
import { DemoEngine } from './gaze/DemoEngine.js'
import { sessionConfig } from './session/config.js'
import { saveSession } from './session/history.js'
import { scoreSession } from './session/score.js'
import Welcome from './screens/Welcome.jsx'
import Calibration from './screens/Calibration.jsx'
import Session from './screens/Session.jsx'
import Results from './screens/Results.jsx'
import History from './screens/History.jsx'

export default function App() {
  const [phase, setPhase] = useState('welcome')
  const [mode, setMode] = useState('live')
  const [adhd, setAdhd] = useState(false)
  const [auto, setAuto] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [historyError, setHistoryError] = useState(false)
  const [loadingMsg, setLoadingMsg] = useState('')
  const engineRef = useRef(null)
  const videoRef = useRef(null)

  const cleanupEngine = useCallback(() => {
    if (engineRef.current) engineRef.current.stop()
    engineRef.current = null
    videoRef.current = null
  }, [])

  useEffect(() => cleanupEngine, [cleanupEngine])

  const handleTrackingError = useCallback((error) => {
    cleanupEngine()
    setError('EyeTrax tracking failed. ' + error.message)
    setPhase('welcome')
  }, [cleanupEngine])

  const finishCalibration = useCallback(() => setPhase('session'), [])

  async function handleStart({ mode, adhd, auto }) {
    setMode(mode)
    setAdhd(adhd)
    setAuto(!!auto)
    setError(null)
    setHistoryError(false)

    if (mode === 'demo') {
      engineRef.current = new DemoEngine(adhd)
      setPhase('session')
      return
    }

    setPhase('loading')
    const engine = new GazeEngine(sessionConfig.gaze.smoothing, handleTrackingError)
    engineRef.current = engine
    try {
      setLoadingMsg('Loading EyeTrax…')
      await engine.init()
      if (engineRef.current !== engine) return
      setLoadingMsg('Requesting camera…')
      const video = await engine.startCamera()
      if (engineRef.current !== engine) return
      videoRef.current = video
      setPhase('calibration')
    } catch (e) {
      if (engineRef.current !== engine) return
      cleanupEngine()
      setError(
        'Could not start webcam tracking (' + e.message + '). ' +
        'Check camera permissions, or use Demo mode.'
      )
      setPhase('welcome')
    }
  }

  function handleSessionComplete(payload) {
    cleanupEngine()
    try {
      const res = scoreSession(payload)
      try {
        saveSession(res)
      } catch {
        setHistoryError(true)
      }
      setResult(res)
      setPhase('results')
    } catch (e) {
      setError('Scoring failed: ' + e.message)
      setPhase('welcome')
    }
  }

  function restart() {
    cleanupEngine()
    setResult(null)
    setPhase('welcome')
  }

  const showChrome = ['welcome', 'results', 'history'].includes(phase)

  return (
    <div className="app">
      {showChrome && (
        <div className="topbar">
          <div className="brand">
            <span className="logo">◎</span>
            NeuroGaze <small>attention screening</small>
          </div>
          <div className="navlinks">
            <button onClick={() => setPhase('welcome')}>Home</button>
            <button onClick={() => setPhase('history')}>History</button>
          </div>
        </div>
      )}

      {error && phase === 'welcome' && (
        <div className="wrap" style={{ paddingBottom: 0 }}>
          <div className="err card">{error}</div>
        </div>
      )}

      {phase === 'welcome' && <Welcome onStart={handleStart} />}

      {phase === 'loading' && (
        <div className="wrap center-col">
          <div className="spinner" />
          <p className="lead">{loadingMsg}</p>
        </div>
      )}

      {phase === 'calibration' && engineRef.current && (
        <Calibration
          engine={engineRef.current}
          onDone={finishCalibration}
          onError={handleTrackingError}
          onCancel={restart}
        />
      )}

      {phase === 'session' && engineRef.current && (
        <Session
          engine={engineRef.current}
          cfg={sessionConfig}
          mode={mode}
          adhd={adhd}
          auto={auto}
          video={videoRef.current}
          onComplete={handleSessionComplete}
        />
      )}

      {phase === 'results' && result && (
        <Results result={result} historyError={historyError} onRestart={restart} onHistory={() => setPhase('history')} />
      )}

      {phase === 'history' && <History onBack={() => setPhase('welcome')} />}
    </div>
  )
}
