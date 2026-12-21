import React, { useEffect, useRef, useState } from 'react'
import { Stage } from '../tasks/engine.js'
import { TASK_LIST, runTask } from '../tasks/tasks.js'

export default function Session({ engine, cfg, mode, adhd, auto, video, onComplete }) {
  const taskCanvasRef = useRef(null)
  const gazeCanvasRef = useRef(null)
  const pipRef = useRef(null)
  const stageRef = useRef(null)
  const [taskIdx, setTaskIdx] = useState(0)
  const [phase, setPhase] = useState('instr') // instr | running | scoring
  const [status, setStatus] = useState('')
  const [faceOk, setFaceOk] = useState(true)
  const resultsRef = useRef({})

  useEffect(() => () => {
    stageRef.current?.stopRecording()
    stageRef.current = null
  }, [])

  // size canvases to the viewport
  useEffect(() => {
    function resize() {
      for (const c of [taskCanvasRef.current, gazeCanvasRef.current]) {
        if (!c) continue
        c.width = window.innerWidth
        c.height = window.innerHeight
      }
    }
    resize()
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])

  // attach webcam PIP
  useEffect(() => {
    if (video && pipRef.current) pipRef.current.srcObject = video.srcObject
  }, [video])

  // continuous gaze-cursor overlay + face flag
  useEffect(() => {
    let raf
    function draw() {
      const c = gazeCanvasRef.current
      if (c) {
        const ctx = c.getContext('2d')
        ctx.clearRect(0, 0, c.width, c.height)
        const g = engine.getLatest()
        if (g) {
          ctx.beginPath()
          ctx.arc(g.x * c.width, g.y * c.height, 12, 0, Math.PI * 2)
          ctx.fillStyle = 'rgba(91,140,255,0.35)'
          ctx.fill()
          ctx.lineWidth = 2
          ctx.strokeStyle = 'rgba(91,140,255,0.9)'
          ctx.stroke()
        }
      }
      if (engine.faceVisible !== undefined) setFaceOk(engine.faceVisible)
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [engine])

  async function begin() {
    setPhase('running')
    const task = TASK_LIST[taskIdx]
    const stage = new Stage(taskCanvasRef.current, engine)
    stageRef.current = stage
    const result = await runTask(task.name, stage, cfg, setStatus)
    if (stageRef.current !== stage) return
    stageRef.current = null
    resultsRef.current[task.name] = result
    stage.clear()

    if (taskIdx + 1 < TASK_LIST.length) {
      setTaskIdx(taskIdx + 1)
      setPhase('instr')
    } else {
      setPhase('scoring')
      const payload = {
        mode,
        adhd_mode: !!adhd,
        platform: 'web',
        tasks: resultsRef.current,
      }
      onComplete(payload)
    }
  }

  // auto-run: advance through each task hands-free after a short preview of the
  // instruction card (skippable with the "Start now" button).
  useEffect(() => {
    if (!auto || phase !== 'instr') return
    const id = setTimeout(() => begin(), 1800)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, phase, taskIdx])

  const task = TASK_LIST[taskIdx]

  return (
    <div className="stage-root">
      <canvas ref={taskCanvasRef} className="stage-canvas" />
      <canvas ref={gazeCanvasRef} className="stage-canvas" />

      {phase === 'running' && (
        <div className="stage-hud">
          <span className="pill">{status}</span>
        </div>
      )}

      {mode === 'live' && (
        <>
          <div className="pip"><video ref={pipRef} autoPlay playsInline muted /></div>
          <div className={`face-flag ${faceOk ? 'face-ok' : 'face-bad'}`}>
            {faceOk ? '● face detected' : '● no face — center yourself'}
          </div>
        </>
      )}

      {phase === 'instr' && (
        <div className="instr-overlay">
          <div className="box">
            <div className="stepdots">
              {TASK_LIST.map((t, i) => (
                <i key={t.name} className={i < taskIdx ? 'done' : i === taskIdx ? 'cur' : ''} />
              ))}
            </div>
            <h2>{task.label}</h2>
            <p>{task.instr}</p>
            <p style={{ fontSize: 13, opacity: 0.7 }}>
              Task {taskIdx + 1} of {TASK_LIST.length}
            </p>
            <button className="btn" style={{ marginTop: 12 }} onClick={begin}>
              {auto ? `Start now →` : `Begin ${task.label} →`}
            </button>
            {auto && (
              <p style={{ fontSize: 12, opacity: 0.6, marginTop: 10 }}>
                Auto-running — starting in a moment…
              </p>
            )}
          </div>
        </div>
      )}

      {phase === 'scoring' && (
        <div className="instr-overlay">
          <div className="box center-col">
            <div className="spinner" />
            <p>Scoring your session…</p>
          </div>
        </div>
      )}
    </div>
  )
}
