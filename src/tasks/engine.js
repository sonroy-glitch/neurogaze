// Canvas stage + 30 Hz gaze recorder shared by all five tasks.
// Coordinates in task code are normalised [0,1]; the stage scales to pixels.

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export class Stage {
  constructor(taskCanvas, engine) {
    this.canvas = taskCanvas
    this.ctx = taskCanvas.getContext('2d')
    this.engine = engine // gaze engine (live or demo)
    this._recording = false
    this._gaze = []
    this._events = []
    this._interval = null
    this._t0 = 0
  }

  get w() { return this.canvas.width }
  get h() { return this.canvas.height }

  clear() {
    this.ctx.fillStyle = '#000'
    this.ctx.fillRect(0, 0, this.w, this.h)
  }

  dot(nx, ny, r, color) {
    this.ctx.fillStyle = color
    this.ctx.beginPath()
    this.ctx.arc(nx * this.w, ny * this.h, r, 0, Math.PI * 2)
    this.ctx.fill()
  }

  cross(nx, ny, size = 20, color = '#fff') {
    const x = nx * this.w, y = ny * this.h
    this.ctx.strokeStyle = color
    this.ctx.lineWidth = 2
    this.ctx.beginPath()
    this.ctx.moveTo(x - size, y); this.ctx.lineTo(x + size, y)
    this.ctx.moveTo(x, y - size); this.ctx.lineTo(x, y + size)
    this.ctx.stroke()
  }

  // Tell the (demo) engine where the stimulus is so simulated gaze reacts.
  setStimulus(nx, ny) {
    if (this.engine.setTarget) this.engine.setTarget(nx === null ? null : { x: nx, y: ny })
  }

  gaze() {
    return this.engine.getLatest()
  }

  startRecording() {
    this._recording = true
    this._gaze = []
    this._events = []
    this._t0 = performance.now()
    let lastSampleTime = this._t0 / 1000
    this._interval = setInterval(() => {
      const g = this.engine.getLatest()
      if (g && g.t > lastSampleTime) {
        lastSampleTime = g.t
        this._gaze.push({ t: g.t - this._t0 / 1000, x: g.x, y: g.y })
      }
    }, 1000 / 30)
  }

  logEvent(type, extra = {}) {
    if (this._recording)
      this._events.push({ type, t: (performance.now() - this._t0) / 1000, ...extra })
  }

  stopRecording() {
    this._recording = false
    if (this._interval) clearInterval(this._interval)
    return { gaze: this._gaze, events: this._events }
  }
}
