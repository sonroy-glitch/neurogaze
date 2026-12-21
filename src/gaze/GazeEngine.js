import { EyeTraxFeatures, fitEyeTrax } from './eyetrax.js'

export const MIN_CALIBRATION_SAMPLES = 4
const MAX_SAMPLES = 30
const clamp = (value) => Math.min(1, Math.max(0, value))

export class GazeEngine {
  constructor(alpha = 0.6, onError) {
    this.alpha = alpha
    this.onError = onError
    this.extractor = new EyeTraxFeatures()
    this.calibration = []
    this.point = null
    this.latest = null
    this.smoothed = null
    this.faceVisible = false
    this.lastVideoTime = -1
  }

  async init() {
    const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision')
    const fileset = await FilesetResolver.forVisionTasks('/eyetrax/wasm')
    if (this.stopped) return
    const landmarker = await FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: '/eyetrax/face_landmarker.task', delegate: 'CPU' },
      runningMode: 'VIDEO',
      numFaces: 1,
    })
    if (this.stopped) landmarker.close()
    else this.landmarker = landmarker
  }

  async startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Webcam access requires HTTPS or localhost.')
    }
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480, frameRate: { ideal: 30, max: 30 }, facingMode: 'user' },
      audio: false,
    })
    if (this.stopped) {
      this.stop()
      return null
    }

    const video = document.createElement('video')
    video.srcObject = this.stream
    video.playsInline = true
    video.muted = true
    this.video = video
    await video.play()
    if (this.stopped) return null

    this.stream.getVideoTracks()[0].addEventListener('ended', () => {
      if (this.running) this.onError(new Error('The webcam disconnected.'))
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
    this.stream?.getTracks().forEach((track) => track.stop())
    if (this.video) this.video.srcObject = null
    const landmarker = this.landmarker
    this.landmarker = null
    landmarker?.close()
    this.latest = null
  }

  get samples() {
    return this.calibration[this.point]?.length ?? 0
  }

  startCalibrationPoint(index) {
    this.point = index
    this.calibration[index] = []
  }

  endCalibrationPoint() {
    this.point = null
  }

  calibrate(targets) {
    if (targets.some((_, index) => (this.calibration[index]?.length ?? 0) < MIN_CALIBRATION_SAMPLES)) {
      throw new Error('EyeTrax needs clear samples from all nine calibration points.')
    }
    const features = this.calibration.flat()
    const labels = targets.flatMap((target, index) => this.calibration[index].map(() => target))
    this.predict = fitEyeTrax(features, labels)
    this.calibration = []
  }

  _loop() {
    if (!this.running) return
    const video = this.video
    if (video.readyState >= 2 && video.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = video.currentTime
      try {
        this._sample()
      } catch (error) {
        this.onError(error)
        return
      }
    }
    if (video.requestVideoFrameCallback) {
      this.videoFrame = video.requestVideoFrameCallback(() => this._loop())
    } else {
      this.animation = requestAnimationFrame(() => this._loop())
    }
  }

  _sample() {
    const now = performance.now()
    const { faceLandmarks } = this.landmarker.detectForVideo(this.video, now)
    const landmarks = faceLandmarks[0]
    this.faceVisible = Boolean(landmarks)
    const features = this.extractor.extract(landmarks)
    if (!features) {
      this.latest = null
      if (!this.faceVisible) this.smoothed = null
      return
    }

    if (!this.predict) {
      if (this.point !== null && this.samples < MAX_SAMPLES) this.calibration[this.point].push(features)
      return
    }
    const [x, y] = this.predict(features)
    const prev = this.smoothed
    const sx = prev ? this.alpha * prev.x + (1 - this.alpha) * x : x
    const sy = prev ? this.alpha * prev.y + (1 - this.alpha) * y : y
    this.smoothed = { x: sx, y: sy }
    this.latest = { t: now / 1000, x: clamp(sx), y: clamp(sy), confidence: 1 }
  }

  getLatest() {
    return this.latest
  }
}
