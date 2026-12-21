export const sessionConfig = {
  gaze: { smoothing: 0.6 },
  tasks: {
    fixation: { n_blocks: 3, block_duration_s: 10 },
    prosaccade: { n_trials: 20, response_window_ms: 1500 },
    antisaccade: { gap_duration_ms: 200 },
    pursuit: { duration_s: 30 },
    distractor: { n_trials: 20, n_distractors: 5, display_duration_ms: 2000 },
  },
}
