// The five cognitive tasks, ported from src/tasks/*.py to run on a canvas Stage.
// Each returns { gaze, events, trials } which the backend scores unchanged.
import { Stage, sleep } from './engine.js'

const CENTER = 0.5
// prosaccade/antisaccade horizontal target offset (normalised). 10° at the
// pygame scale (target_px = deg * W/60) is ~0.17 of screen width.
const ECC = 0.17
const THRESH = 0.1 // gaze must cross this far from centre to count as a saccade

async function fixation(stage, cfg, onStatus) {
  const { n_blocks, block_duration_s } = cfg.tasks.fixation
  stage.startRecording()
  stage.setStimulus(CENTER, CENTER)
  for (let b = 0; b < n_blocks; b++) {
    onStatus(`Fixation block ${b + 1}/${n_blocks}`)
    stage.logEvent('fixation_onset', { block: b })
    stage.clear()
    stage.dot(CENTER, CENTER, 15, '#fff')
    await sleep(block_duration_s * 1000)
    stage.logEvent('fixation_offset', { block: b })
    stage.clear()
    await sleep(1000)
  }
  const rec = stage.stopRecording()
  return { ...rec, trials: [] }
}

async function saccadeTask(stage, cfg, onStatus, { name, anti }) {
  const { n_trials, response_window_ms } = cfg.tasks.prosaccade
  const gap = anti ? cfg.tasks.antisaccade.gap_duration_ms : 500
  stage.startRecording()
  const trials = []
  for (let i = 0; i < n_trials; i++) {
    onStatus(`${name} trial ${i + 1}/${n_trials}`)
    // fixation cross
    stage.setStimulus(CENTER, CENTER)
    stage.clear(); stage.cross(CENTER, CENTER)
    await sleep(gap)

    const side = Math.random() < 0.5 ? -1 : 1
    const targetX = CENTER + side * ECC
    stage.logEvent('stimulus_onset', { position: [targetX, CENTER], side })

    // For demo mode: correct behaviour is look-toward (pro) / look-away (anti).
    const lookX = anti ? CENTER - side * ECC : targetX
    stage.setStimulus(lookX, CENTER)

    stage.clear()
    stage.dot(targetX, CENTER, 15, anti ? '#f00' : '#ff0')

    const start = performance.now()
    let responseTime = null
    let correct = anti ? false : false
    while (performance.now() - start < response_window_ms) {
      const g = stage.gaze()
      if (g && g.t * 1000 >= start) {
        const gx = g.x - CENTER
        const latency = g.t - start / 1000
        if (anti) {
          // correct = looked to the OPPOSITE side of the target
          if (side * gx < -THRESH) { responseTime = latency; correct = true; break }
        } else {
          // correct = looked TOWARD the target
          if (side * gx > THRESH) { responseTime = latency; break }
        }
      }
      await sleep(10)
    }
    if (!anti) correct = responseTime !== null
    trials.push({ response_time: responseTime, correct, extra: { side } })

    stage.clear()
    await sleep(500)
  }
  const rec = stage.stopRecording()
  return { ...rec, trials }
}

async function pursuit(stage, cfg, onStatus) {
  const { duration_s } = cfg.tasks.pursuit
  const radius = 0.35
  stage.startRecording()
  onStatus('Follow the moving dot')
  const start = performance.now()
  await new Promise((resolve) => {
    function frame() {
      const t = (performance.now() - start) / 1000
      if (t >= duration_s) return resolve()
      const angle = (2 * Math.PI * t) / 5.0
      const tx = CENTER + radius * Math.cos(angle)
      const ty = CENTER + radius * Math.sin(angle)
      stage.setStimulus(tx, ty)
      stage.logEvent('target_pos', { position: [tx, ty] })
      stage.clear()
      stage.dot(tx, ty, 15, '#0f0')
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  })
  const rec = stage.stopRecording()
  return { ...rec, trials: [] }
}

async function distractor(stage, cfg, onStatus) {
  const { n_trials, n_distractors, display_duration_ms } = cfg.tasks.distractor
  stage.startRecording()
  const trials = []
  const HIT = 0.06 // normalised "on target/distractor" radius (~50px @ 800h)
  for (let i = 0; i < n_trials; i++) {
    onStatus(`Distractor trial ${i + 1}/${n_trials}`)
    const tx = 0.1 + Math.random() * 0.8
    const ty = 0.1 + Math.random() * 0.8
    const distractors = Array.from({ length: n_distractors }, () => ({
      x: 0.1 + Math.random() * 0.8,
      y: 0.1 + Math.random() * 0.8,
    }))
    stage.setStimulus(tx, ty)
    stage.clear()
    stage.dot(tx, ty, 15, '#f00')
    for (const d of distractors) stage.dot(d.x, d.y, 15, '#00f')
    stage.logEvent('stimulus_onset', { target_pos: [tx, ty] })

    let onTarget = 0
    let onDistractor = 0
    const start = performance.now()
    while (performance.now() - start < display_duration_ms) {
      const g = stage.gaze()
      if (g) {
        if (Math.hypot(g.x - tx, g.y - ty) < HIT) onTarget++
        for (const d of distractors) {
          if (Math.hypot(g.x - d.x, g.y - d.y) < HIT) onDistractor++
        }
      }
      await sleep(16)
    }
    const total = onTarget + onDistractor
    const ratio = total > 0 ? onDistractor / total : 0
    trials.push({ response_time: null, correct: null, extra: { distractor_ratio: ratio } })
    stage.clear()
    await sleep(500)
  }
  const rec = stage.stopRecording()
  return { ...rec, trials }
}

export const TASK_LIST = [
  { name: 'fixation', label: 'Fixation', instr: 'Stare at the dot in the center.' },
  { name: 'prosaccade', label: 'Pro-saccade', instr: 'Look TOWARD the target as soon as it appears.' },
  { name: 'antisaccade', label: 'Anti-saccade', instr: 'Look AWAY from the target — to the opposite side.' },
  { name: 'pursuit', label: 'Smooth Pursuit', instr: 'Follow the moving dot with your eyes.' },
  { name: 'distractor', label: 'Distractor', instr: 'Focus on the RED circle, ignore the blue ones.' },
]

export async function runTask(name, stage, cfg, onStatus) {
  switch (name) {
    case 'fixation': return fixation(stage, cfg, onStatus)
    case 'prosaccade': return saccadeTask(stage, cfg, onStatus, { name: 'Pro-saccade', anti: false })
    case 'antisaccade': return saccadeTask(stage, cfg, onStatus, { name: 'Anti-saccade', anti: true })
    case 'pursuit': return pursuit(stage, cfg, onStatus)
    case 'distractor': return distractor(stage, cfg, onStatus)
    default: throw new Error('unknown task ' + name)
  }
}
