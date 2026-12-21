import numpy as np
from scipy.signal import welch


class RichFeatureExtractor:
    """Extracts 28 features from raw gaze/pupil data for ML training.

    Pupil group redesigned around ADHD biomarkers from Rojas-Libanio et al.
    (2019): replaces redundant summary stats with task-evoked dilation slope,
    attention-decay delta, dynamic range, detrended variability, and slow-
    oscillation spectral power.
    """

    FEATURE_NAMES = [
        # gaze (7)
        "gaze_x_mean", "gaze_x_std", "gaze_y_mean", "gaze_y_std",
        "gaze_dispersion", "gaze_range_x", "gaze_range_y",
        # saccade (7)
        "velocity_mean", "velocity_std", "saccade_count",
        "saccade_amplitude_mean", "saccade_amplitude_std",
        "peak_velocity", "velocity_cv",
        # fixation (7)
        "fixation_count", "fixation_duration_mean", "fixation_duration_std",
        "fixation_ratio", "fixation_duration_cv", "mean_sample_interval",
        "fixation_duration_max",
        # pupil dilation (7)
        "pupil_size_mean",         # overall arousal level
        "pupil_size_cv",           # normalised variability (key ADHD marker)
        "pupil_trend_slope",       # linear drift — task-evoked dilation direction
        "pupil_detrended_std",     # moment-to-moment variability after removing trend
        "pupil_dynamic_range",     # pct90 - pct10 (full dilation range)
        "pupil_second_half_delta", # 2nd-half mean - 1st-half mean (attention decay)
        "pupil_low_freq_power",    # 0.01-0.10 Hz fraction (slow arousal oscillations)
    ]

    def feature_names(self):
        return self.FEATURE_NAMES

    def extract(self, df):
        """Returns a list of 28 numbers from one participant's DataFrame."""
        features = []
        features.extend(self._gaze_features(df))
        features.extend(self._saccade_features(df))
        features.extend(self._fixation_features(df))
        features.extend(self._pupil_features(df))
        return features

    def _gaze_features(self, df):
        x = df['gaze_x'].values
        y = df['gaze_y'].values
        return [
            np.mean(x), np.std(x), np.mean(y), np.std(y),
            np.sqrt(np.var(x) + np.var(y)),   # same dispersion formula as Phase 3!
            np.max(x) - np.min(x),
            np.max(y) - np.min(y)
        ]

    def _saccade_features(self, df):
        x = df['gaze_x'].values
        y = df['gaze_y'].values
        t = df['time_ms'].values

        # time difference between consecutive samples (seconds)
        dt = np.diff(t) / 1000.0
        dt[dt == 0] = 1e-6  # avoid division by zero

        # distance moved between consecutive samples
        dx = np.diff(x)
        dy = np.diff(y)
        dist = np.sqrt(dx**2 + dy**2)

        # velocity = distance / time
        velocity = dist / dt

        # saccades = fast movements (more than 2 std above average speed)
        threshold = np.mean(velocity) + 2 * np.std(velocity)
        saccade_mask = velocity > threshold
        saccade_amplitudes = dist[saccade_mask]

        return [
            np.mean(velocity), np.std(velocity),
            np.sum(saccade_mask),  # saccade count
            np.mean(saccade_amplitudes) if len(saccade_amplitudes) > 0 else 0.0,
            np.std(saccade_amplitudes) if len(saccade_amplitudes) > 0 else 0.0,
            np.max(velocity),
            np.std(velocity) / (np.mean(velocity) + 1e-6)  # velocity CV
        ]

    def _fixation_features(self, df):
        fixation = df['fixation'].values
        t = df['time_ms'].values

        # find lengths of consecutive runs of fixation==1
        durations = []
        current_run = 0
        for f in fixation:
            if f == 1:
                current_run += 1
            else:
                if current_run > 0:
                    durations.append(current_run)
                current_run = 0
        if current_run > 0:
            durations.append(current_run)
        if len(durations) == 0:
            durations = [0]

        fixation_ratio = np.sum(fixation) / len(fixation)

        return [
            len(durations),
            np.mean(durations), np.std(durations),
            fixation_ratio,
            np.std(durations) / (np.mean(durations) + 1e-6),
            np.mean(np.diff(t)) if len(t) > 1 else 0.0,
            np.max(durations)
        ]

    def _pupil_features(self, df):
        pupil = df['pupil_size'].values
        t     = df['time_ms'].values

        if len(pupil) < 20:
            return [float('nan')] * 7

        # overall level and normalised variability
        mean_p = float(np.mean(pupil))
        cv_p   = float(np.std(pupil) / (mean_p + 1e-6))

        # linear trend over the session (normalised time → slope in pupil-units/session)
        t_norm = (t - t[0]) / (t[-1] - t[0] + 1e-6)
        coeffs = np.polyfit(t_norm, pupil, 1)
        slope  = float(coeffs[0])

        # variability after removing the linear trend
        detrended     = pupil - np.polyval(coeffs, t_norm)
        detrended_std = float(np.std(detrended))

        # dynamic range using robust percentiles (strips blink artefacts)
        blink_floor = np.percentile(pupil, 2)
        clean = pupil[pupil > blink_floor] if (pupil > blink_floor).sum() >= 5 else pupil
        dyn_range = float(np.percentile(clean, 90) - np.percentile(clean, 10))

        # attention-decay: 2nd-half mean minus 1st-half mean
        mid   = len(pupil) // 2
        delta = float(np.mean(pupil[mid:]) - np.mean(pupil[:mid]))

        # slow-oscillation power (0.01-0.10 Hz) — linked to arousal lapses in ADHD
        dt_ms   = float(np.median(np.diff(t)))
        fs      = 1000.0 / (dt_ms + 1e-6)
        nperseg = min(512, len(pupil) // 2)
        if nperseg >= 4:
            freqs, psd = welch(pupil, fs=fs, nperseg=nperseg)
            total    = np.sum(psd) + 1e-10
            low_mask = (freqs >= 0.01) & (freqs < 0.10)
            low_freq_power = float(np.sum(psd[low_mask]) / total) if low_mask.any() else 0.0
        else:
            low_freq_power = float('nan')

        return [mean_p, cv_p, slope, detrended_std, dyn_range, delta, low_freq_power]
