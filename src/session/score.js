const NORMS = {
  fixation_drift_rms: { mean: 0.015, std: 0.008 },
  gaze_dispersion: { mean: 0.18, std: 0.06 },
  inhibitory_error_rate: { mean: 0.12, std: 0.08 },
  saccade_latency_cv: { mean: 0.22, std: 0.07 },
  rtv_score: { mean: 0.25, std: 0.10 },
  distractor_ratio: { mean: 0.25, std: 0.10 },
  tracking_error_rms: { mean: 0.04, std: 0.02 },
}

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length
const variance = (values) => {
  const center = mean(values)
  return mean(values.map((value) => (value - center) ** 2))
}
const latency = (task) => (task?.trials ?? []).map((trial) => trial.response_time).filter(Number.isFinite)
const latencyVariation = (values) => values.length < 2 ? NaN : Math.sqrt(variance(values)) / (mean(values) + 1e-6)
const round = (value, places) => Number(value.toFixed(places))

function trackingError(task) {
  const targets = (task?.events ?? []).filter((event) => event.type === 'target_pos')
  if (targets.length === 0) return NaN
  let index = 0
  const errors = (task.gaze ?? []).map(({ x, y, t }) => {
    // The recorder emits samples and targets in time order. Keep the earlier
    // target when two timestamps are equally close to a sample.
    while (index + 1 < targets.length &&
      Math.abs(targets[index + 1].t - t) < Math.abs(targets[index].t - t)) index++
    const [targetX, targetY] = targets[index].position
    return (x - targetX) ** 2 + (y - targetY) ** 2
  })
  return Math.sqrt(mean(errors))
}

function category(score, count) {
  if (!count) return 'insufficient_data'
  if (score < 30) return 'low_concern'
  if (score < 55) return 'monitor'
  if (score < 70) return 'elevated_concern'
  return 'high_concern'
}

export function scoreSession({ tasks, mode, platform }) {
  const fixation = tasks.fixation?.gaze ?? []
  const prosaccadeTimes = latency(tasks.prosaccade)
  const features = {
    fixation_drift_rms: Math.sqrt(mean(fixation.map(({ x, y }) => (x - 0.5) ** 2 + (y - 0.5) ** 2))),
    gaze_dispersion: Math.sqrt(variance(fixation.map(({ x }) => x)) + variance(fixation.map(({ y }) => y))),
    inhibitory_error_rate: mean((tasks.antisaccade?.trials ?? []).map(({ correct }) => Number(!correct))),
    saccade_latency_cv: latencyVariation(prosaccadeTimes),
    rtv_score: latencyVariation([...prosaccadeTimes, ...latency(tasks.antisaccade)]),
    distractor_ratio: mean((tasks.distractor?.trials ?? []).map(({ extra }) => extra.distractor_ratio)),
    tracking_error_rms: trackingError(tasks.pursuit),
  }

  const zScores = []
  const featureInsights = Object.entries(NORMS).map(([name, norm]) => {
    const value = features[name]
    if (!Number.isFinite(value)) {
      features[name] = null
      return { name, value: null, z_score: 0, interpretation: 'No data available' }
    }
    const z = (value - norm.mean) / norm.std
    zScores.push(Math.max(-2, Math.min(3.5, z)))
    const interpretation = z > 1 ? 'Elevated vs typical' : z < -1 ? 'Lower than typical' : 'Within typical range'
    return { name, value, z_score: round(z, 3), interpretation }
  })
  const count = zScores.length
  const score = count ? (mean(zScores) + 2) / 5.5 * 100 : 0

  return {
    session_id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
    mode,
    platform,
    features,
    risk: {
      composite_score: round(score, 2),
      category: category(score, count),
      confidence: round(count / featureInsights.length, 3),
      model_used: 'rules',
      n_valid_features: count,
      feature_insights: featureInsights,
    },
  }
}
