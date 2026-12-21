import { gazeSocketUrl } from '../api.js'

const NO_TARGET = 255
const clamp = (value) => Math.min(1, Math.max(0, value))

export class GazeEngine {
  constructor(alpha = 0.6, onError) {
    this.alpha = alpha
    this.onError = onError
    this.latest = null
    this.smoothed = null
    this.faceVisible = false
    this.point = NO_TARGET
    this.samples = 0
    this.lastVideoTime = -1
  }

  async init() {
    this.socket = new WebSocket(gazeSocketUrl())
    this.socket.addEventListener('close', () => {
      this._fail(new Error('The EyeTrax connection closed.'))
    })
    const { ready } = await this._exchange(undefined, 45_000)
    if (!ready) throw new Error('The backend did not initialize EyeTrax.')
  }

  async startCamera() {
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480, frameRate: { ideal: 30, max: 30 }, facingMode: 'user' },
      audio: false,
    })
    if (this.stopped || this.socket.readyState !== WebSocket.OPEN) {
      this.stop()
      throw new Error('The EyeTrax connection closed before the camera started.')
    }

    const video = document.createElement('video')
    video.srcObject = this.stream
    video.playsInline = true
    video.muted = true
    this.video = video
    await video.play()
    if (this.stopped || this.socket.readyState !== WebSocket.OPEN) {
      throw new Error('The EyeTrax connection closed before the camera started.')
    }

    this.canvas = document.createElement('canvas')
    const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight))
    this.canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
    this.canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
    this.context = this.canvas.getContext('2d', { alpha: false })
    this.stream.getVideoTracks()[0].addEventListener('ended', () => {
      this._fail(new Error('The webcam disconnected.'))
    })
    this.running = true
    this._loop()
    return video
  }

  stop() {
    this.stopped = true
    this.running = false
    if (this.videoFrame !== undefined) this.video.cancelVideoFrameCallback(this.videoFrame)
    if (this.animation !== undefined) cancelAnimationFrame(this.animation)
    this.socket?.close()
    this.stream?.getTracks().forEach((track) => track.stop())
    if (this.video) this.video.srcObject = null
    this.latest = null
  }

  startCalibrationPoint(index) {
    this.point = index
    this.samples = 0
  }

  endCalibrationPoint() {
    this.point = NO_TARGET
  }

  async calibrate(targets) {
    this.training = true
    try {
      await this.frameJob
      if (!this.running) return
      const { trained } = await this._exchange(JSON.stringify(targets))
      if (!trained) throw new Error('EyeTrax did not complete calibration.')
      this.point = NO_TARGET
    } finally {
      this.training = false
    }
  }

  _exchange(payload, timeout = 5000) {
    const socket = this.socket
    return new Promise((resolve, reject) => {
      function cleanup() {
        clearTimeout(timer)
        socket.removeEventListener('message', receive)
        socket.removeEventListener('close', disconnected)
      }
      function fail(error) {
        cleanup()
        reject(error)
      }
      function receive(event) {
        cleanup()
        try {
          const data = JSON.parse(event.data)
          if (data.error) throw new Error(data.error)
          resolve(data)
        } catch (error) {
          reject(error)
        }
      }
      function disconnected() {
        fail(new Error('Could not connect to EyeTrax.'))
      }
      const timer = setTimeout(() => fail(new Error('EyeTrax did not respond in time.')), timeout)
      socket.addEventListener('message', receive)
      socket.addEventListener('close', disconnected)
      if (payload !== undefined) {
        if (socket.readyState !== WebSocket.OPEN) return disconnected()
        try {
          socket.send(payload)
        } catch (error) {
          fail(error)
        }
      }
    })
  }

  _loop() {
    if (!this.running) return
    const video = this.video
    if (!this.frameJob && !this.training && video.readyState >= 2 && video.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = video.currentTime
      this.frameJob = this._sample()
        .catch((error) => this._fail(error))
        .finally(() => { this.frameJob = null })
    }
    if (video.requestVideoFrameCallback) {
      this.videoFrame = video.requestVideoFrameCallback(() => this._loop())
    } else {
      this.animation = requestAnimationFrame(() => this._loop())
    }
  }

  async _sample() {
    const t = performance.now() / 1000
    const point = this.point
    this.context.drawImage(this.video, 0, 0, this.canvas.width, this.canvas.height)
    const jpeg = await new Promise((resolve) => this.canvas.toBlob(resolve, 'image/jpeg', 0.75))
    if (!this.running) return
    if (!jpeg) throw new Error('Could not encode a webcam frame.')

    // The point index ties each calibration sample to the dot shown at capture time.
    const frame = new Blob([Uint8Array.of(point), jpeg])
    const { faceVisible, samples, x, y } = await this._exchange(frame)
    if (!this.running) return
    this.faceVisible = faceVisible
    if (point === this.point && samples !== undefined) this.samples = samples

    if (Number.isFinite(x) && Number.isFinite(y)) {
      const prev = this.smoothed
      const sx = prev ? this.alpha * prev.x + (1 - this.alpha) * x : x
      const sy = prev ? this.alpha * prev.y + (1 - this.alpha) * y : y
      this.smoothed = { x: sx, y: sy }
      this.latest = { t, x: clamp(sx), y: clamp(sy), confidence: 1 }
    } else {
      this.latest = null
      if (!faceVisible) this.smoothed = null
    }
  }

  _fail(error) {
    if (this.running) this.onError(error)
  }

  getLatest() {
    return this.latest
  }
}
