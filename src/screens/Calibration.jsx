import React, { useEffect, useState } from 'react'
import { MIN_CALIBRATION_SAMPLES } from '../gaze/GazeEngine.js'
import { sleep } from '../tasks/engine.js'

const POINTS = []
for (const y of [0.12, 0.5, 0.88]) for (const x of [0.1, 0.5, 0.9]) POINTS.push([x, y])

export default function Calibration({ engine, onDone, onError, onCancel }) {
  const [idx, setIdx] = useState(0)
  const [status, setStatus] = useState('Look at the dot')

  useEffect(() => {
    let cancelled = false
    async function run() {
      for (let index = 0; index < POINTS.length; index++) {
        setIdx(index)
        setStatus('Look at the dot')
        await sleep(800)
        if (cancelled) return

        engine.startCalibrationPoint(index)
        setStatus('Hold your gaze on the dot')
        await sleep(700)
        while (!cancelled && engine.samples < MIN_CALIBRATION_SAMPLES) {
          setStatus(engine.faceVisible ? 'Hold your gaze on the dot' : 'Center your face in the camera')
          await sleep(100)
        }
        if (cancelled) return
        engine.endCalibrationPoint()
      }
      setStatus('Calibrating EyeTrax…')
      await engine.calibrate(POINTS)
      if (!cancelled) onDone()
    }
    run().catch((error) => { if (!cancelled) onError(error) })
    return () => { cancelled = true }
  }, [engine, onDone, onError])

  const [x, y] = POINTS[idx]
  return (
    <div className="calib-root">
      <div
        className="calib-target"
        style={{
          left: `${x * 100}%`,
          top: `${y * 100}%`,
        }}
      />
      <div className="stage-hud" style={{ top: 24 }}>
        <span className="pill" role="status">
          {status} &nbsp;·&nbsp; {idx + 1}/{POINTS.length}
        </span>
      </div>
      <button className="btn ghost calib-cancel" onClick={onCancel}>Cancel</button>
    </div>
  )
}
