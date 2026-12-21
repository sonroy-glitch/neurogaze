// Simulated gaze — no webcam. Mirrors src/ui/app.py DemoGazeTracker: a random
// walk whose step size grows in ADHD mode. During tasks the runner nudges the
// demo gaze toward the current stimulus so trials produce realistic outcomes.
export class DemoEngine {
  constructor(adhdMode = false) {
    this.mode = 'demo'
    this.adhdMode = adhdMode
    this.faceVisible = true
    this.x = 0.5
    this.y = 0.5
    this.target = null // { x, y } the runner wants the eyes drawn toward
    this.running = true
    this._tick()
  }

  async init() {}
  async startCamera() { return null }
  stop() { this.running = false }
  setCalibration() {}

  // The task runner calls this so demo gaze follows/ignores stimuli plausibly.
  setTarget(target) {
    this.target = target
  }

  _tick() {
    if (!this.running) return
    const noise = this.adhdMode ? 0.08 : 0.02
    // drift toward target (attention), weaker + noisier in ADHD mode
    if (this.target) {
      const pull = this.adhdMode ? 0.06 : 0.18
      this.x += (this.target.x - this.x) * pull
      this.y += (this.target.y - this.y) * pull
    }
    this.x = Math.min(1, Math.max(0, this.x + (Math.random() * 2 - 1) * noise))
    this.y = Math.min(1, Math.max(0, this.y + (Math.random() * 2 - 1) * noise))
    this.latest = {
      t: performance.now() / 1000,
      x: this.x,
      y: this.y,
      confidence: 1.0,
    }
    setTimeout(() => this._tick(), 1000 / 30)
  }

  getLatest() {
    return this.latest
  }
  getRaw() {
    return { rx: this.x, ry: this.y, confidence: 1 }
  }
}
