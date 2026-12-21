// Browser port of EyeTrax 0.4.0 landmark features, blink detection and its
// default standardized ridge model. See public/licenses/eyetrax.txt.

const LANDMARKS = [
  107, 66, 105, 63, 70, 55, 65, 52, 53, 46, 468, 469, 470, 471, 472, 133, 33,
  173, 157, 158, 159, 160, 161, 246, 155, 154, 153, 145, 144, 163, 7,
  243, 190, 56, 28, 27, 29, 30, 247, 130, 25, 110, 24, 23, 22, 26, 112,
  244, 189, 221, 222, 223, 224, 225, 113, 226, 31, 228, 229, 230, 231, 232, 233,
  193, 245, 128, 121, 120, 119, 118, 117, 111, 35, 124, 143, 156,
  336, 296, 334, 293, 300, 285, 295, 282, 283, 276, 473, 476, 475, 474, 477, 362, 263,
  398, 384, 385, 386, 387, 388, 466, 382, 381, 380, 374, 373, 390, 249,
  463, 414, 286, 258, 257, 259, 260, 467, 359, 255, 339, 254, 253, 252, 256, 341,
  464, 413, 441, 442, 443, 444, 445, 342, 446, 261, 448, 449, 450, 451, 452, 453,
  417, 465, 357, 350, 349, 348, 347, 346, 340, 265, 353, 372, 383,
  4, 10, 151, 9, 152, 234, 454, 58, 288,
]

const EPSILON = 1e-9
const subtract = (a, b) => a.map((value, i) => value - b[i])
const scale = (a, factor) => a.map((value) => value * factor)
const unit = (a) => scale(a, 1 / (Math.hypot(...a) + EPSILON))

function dot(a, b) {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i]
  return sum
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

function eyeAspectRatio(landmarks, inner, outer, top, bottom) {
  const horizontal = landmarks[inner]
  const corner = landmarks[outer]
  const upper = landmarks[top]
  const lower = landmarks[bottom]
  const width = Math.hypot(horizontal.x - corner.x, horizontal.y - corner.y)
  return Math.hypot(upper.x - lower.x, upper.y - lower.y) / (width + EPSILON)
}

export class EyeTraxFeatures {
  constructor() {
    this.eyeOpenness = []
  }

  extract(landmarks) {
    if (!landmarks) return null
    if (landmarks.length < 478) throw new Error('EyeTrax requires a face model with iris landmarks.')

    const point = (i) => {
      const { x, y, z } = landmarks[i]
      return [x, y, z]
    }
    const left = point(33)
    const right = point(263)
    const center = left.map((value, i) => (value + right[i]) / 2)
    const eyeLine = subtract(right, left)
    const horizontal = unit(eyeLine)
    const forehead = unit(subtract(point(10), center))
    const vertical = unit(subtract(forehead, scale(horizontal, dot(forehead, horizontal))))
    const depth = unit(cross(horizontal, vertical))
    const interEyeDistance = Math.hypot(dot(eyeLine, horizontal), dot(eyeLine, vertical), dot(eyeLine, depth))
    if (!Number.isFinite(interEyeDistance) || interEyeDistance <= 1e-7) return null

    const ear = (eyeAspectRatio(landmarks, 133, 33, 159, 145) +
                 eyeAspectRatio(landmarks, 362, 263, 386, 374)) / 2
    if (!Number.isFinite(ear)) return null
    this.eyeOpenness.push(ear)
    if (this.eyeOpenness.length > 50) this.eyeOpenness.shift()
    const threshold = this.eyeOpenness.length < 15
      ? 0.2
      : 0.8 * this.eyeOpenness.reduce((sum, value) => sum + value, 0) / this.eyeOpenness.length
    if (ear < threshold) return null

    const features = LANDMARKS.flatMap((index) => {
      const relative = subtract(point(index), center)
      return [horizontal, vertical, depth].map((axis) => dot(relative, axis) / interEyeDistance)
    })
    features.push(
      Math.atan2(horizontal[1], horizontal[0]),
      Math.atan2(-horizontal[2], Math.hypot(vertical[2], depth[2])),
      Math.atan2(vertical[2], depth[2]),
    )
    return features.every(Number.isFinite) ? features : null
  }
}

// Solve the dual ridge system with alpha = 1. Its matrix is sized by the
// calibration sample count, which is smaller than the landmark feature count.
function ridgeFactor(samples) {
  const count = samples.length
  const lower = Array.from({ length: count }, (_, i) => new Float64Array(i + 1))
  for (let i = 0; i < count; i++) {
    for (let j = 0; j <= i; j++) {
      let value = dot(samples[i], samples[j]) + (i === j ? 1 : 0)
      for (let k = 0; k < j; k++) value -= lower[i][k] * lower[j][k]
      lower[i][j] = i === j ? Math.sqrt(value) : value / lower[j][j]
    }
  }
  return lower
}

function ridgeWeights(lower, samples, targets) {
  const count = samples.length
  const dual = Float64Array.from(targets)
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < i; j++) dual[i] -= lower[i][j] * dual[j]
    dual[i] /= lower[i][i]
  }
  for (let i = count - 1; i >= 0; i--) {
    for (let j = i + 1; j < count; j++) dual[i] -= lower[j][i] * dual[j]
    dual[i] /= lower[i][i]
  }

  return samples[0].map((_, column) => samples.reduce((sum, row, i) => sum + row[column] * dual[i], 0))
}

export function fitEyeTrax(samples, targets) {
  const count = samples.length
  const mean = samples[0].map((_, j) => samples.reduce((sum, row) => sum + row[j], 0) / count)
  const deviation = mean.map((center, j) => {
    const variance = samples.reduce((sum, row) => sum + (row[j] - center) ** 2, 0) / count
    // The eye corners and forehead define the coordinate axes. Avoid training
    // on floating-point noise in coordinates that should be constant.
    return variance <= 1e-14 ? 1 : Math.sqrt(variance)
  })
  const standardize = (row) => row.map((value, j) => (value - mean[j]) / deviation[j])
  const standardized = samples.map(standardize)
  const lower = ridgeFactor(standardized)
  const intercept = [0, 1].map((axis) => targets.reduce((sum, target) => sum + target[axis], 0) / count)
  const weights = intercept.map((center, axis) =>
    ridgeWeights(lower, standardized, targets.map((target) => target[axis] - center)))

  return (features) => {
    const row = standardize(features)
    return weights.map((axisWeights, axis) => dot(row, axisWeights) + intercept[axis])
  }
}
