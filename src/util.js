export const CATEGORY = {
  low_concern: { label: 'Low concern', color: '#35c26b' },
  monitor: { label: 'Monitor', color: '#f5b940' },
  elevated_concern: { label: 'Elevated concern', color: '#ff8a3d' },
  high_concern: { label: 'High concern', color: '#ff5470' },
  insufficient_data: { label: 'Insufficient data', color: '#8b95ad' },
}

export const catStyle = (c) => CATEGORY[c] || CATEGORY.insufficient_data

export const scoreColor = (s) =>
  s < 30 ? '#35c26b' : s < 55 ? '#f5b940' : s < 70 ? '#ff8a3d' : '#ff5470'

export const FEATURE_LABEL = {
  fixation_drift_rms: 'Fixation drift',
  gaze_dispersion: 'Gaze dispersion',
  inhibitory_error_rate: 'Inhibitory errors',
  saccade_latency_cv: 'Saccade latency var.',
  prosaccade_latency_cv: 'Saccade latency var.',
  rtv_score: 'Reaction-time var.',
  distractor_ratio: 'Distractibility',
  tracking_error_rms: 'Pursuit tracking error',
}
