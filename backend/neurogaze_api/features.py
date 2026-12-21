import numpy as np
from dataclasses import dataclass

@dataclass
class FeatureVector:
    """Holds the 7 attention biomarkers extracted from a session."""
    fixation_drift_rms: float
    gaze_dispersion: float
    inhibitory_error_rate: float
    prosaccade_latency_cv: float
    rtv_score: float
    distractor_ratio: float
    tracking_error_rms: float

    def to_array(self):
        #returns all features as a numpy array
        return np.array([
            self.fixation_drift_rms,
            self.gaze_dispersion,
            self.inhibitory_error_rate,
            self.prosaccade_latency_cv,
            self.rtv_score,
            self.distractor_ratio,
            self.tracking_error_rms
        ])

class FeatureExtractor:
    """Calculates the 7 attention biomarkers from task results."""

    def _fixation_drift_rms(self,fixation_result):#how far the gaze wandered during fixation
        if fixation_result is None:
            return float('nan')

        gaze_data = fixation_result.gaze_data
        if len(gaze_data.points) == 0:
            return float('nan')

        #target at centre
        xs = gaze_data.screen_x
        ys = gaze_data.screen_y

        #distance between points and centre
        distances = np.sqrt((xs - 0.5)**2 + (ys - 0.5)**2)

        #rms of distances - takes into account big drifts
        return float(np.sqrt(np.mean(distances**2)))

    def _gaze_dispersion(self, fixation_result):#how scattered gaze points were overall
        if fixation_result is None:
            return float('nan')

        gaze_data = fixation_result.gaze_data
        if len(gaze_data.points) == 0:
            return float('nan')

        #fixation gaze points
        xs = gaze_data.screen_x
        ys = gaze_data.screen_y

        #variance of x and y - how points are spread out from their average
        var_x = np.var(xs)
        var_y = np.var(ys)

        #dispersion - combining voth scatters
        return float(np.sqrt(var_x + var_y))

    def _inhibitory_error_rate(self, antisaccade_result):# % of wrong antisaccade trials
        if antisaccade_result is None:
            return float('nan')

        trials = antisaccade_result.trials
        if len(trials) == 0:
            return float('nan')

        #count incorrect trials and calculate rate
        error_count = 0
        for trial in trials:
            if not trial.correct:
                error_count+=1

        error_rate = error_count / len(trials)
        return float(error_rate)

    def _prosaccade_latency_cv(self, prosaccade_result):#how inconsistent reaction times were
        if prosaccade_result is None:
            return float('nan')

        trials = prosaccade_result.trials
        if len(trials) == 0:
            return float('nan')

        #get response times
        response_times = [t.response_time for t in trials if t.response_time is not None]
        if len(response_times) < 2:
            return float('nan')

        #calculate cv - how inconsistent response times are
        mean_rt = np.mean(response_times)
        std_rt = np.std(response_times)
        cv = std_rt / (mean_rt + 1e-6)
        return float(cv)

    def _rtv_score(self, prosaccade_result, antisaccade_result):#combines response time from all tasks
        if prosaccade_result is None and antisaccade_result is None:
            return float('nan')

        all_response_times = []

        #collect from prosaccade
        if prosaccade_result is not None:
            for t in prosaccade_result.trials:
                if t.response_time is not None:
                    all_response_times.append(t.response_time)

        #collect from antisaccade
        if antisaccade_result is not None:
            for t in antisaccade_result.trials:
                if t.response_time is not None:
                    all_response_times.append(t.response_time)

        if len(all_response_times) < 2:
            return float('nan')

        #calculate cv - how inconsistent response times were
        mean_rt = np.mean(all_response_times)
        std_rt = np.std(all_response_times)
        cv = std_rt / (mean_rt + 1e-6)

        return float(cv)

    def _distractor_ratio(self, distractor_result):#average fraction of time looking at distractors
        if distractor_result is None:
            return float('nan')

        trials = distractor_result.trials
        if len(trials) == 0:
            return float('nan')

        #get distractor_ratio
        ratios = [t.extra["distractor_ratio"] for t in trials]

        #average
        return float(np.mean(ratios))

    def _tracking_error_rms(self, pursuit_result):#how far apart were eyes from moving target
        if pursuit_result is None:
            return float('nan')

        gaze_data = pursuit_result.gaze_data
        if len(gaze_data.points) == 0:
            return float('nan')

        #get all target_pos events logged
        target_events = [e for e in gaze_data.events if e["type"] == "target_pos"]

        if len(target_events) == 0:
             return float('nan')

        errors = []
        for point in gaze_data.points:
             #find target position closest in time
             closest_event = min(target_events, key=lambda e: abs(e["timestamp"] - point.timestamp))
             #extract x,y position
             target_x, target_y = closest_event["position"]
             #distance between gaze and target
             error = np.sqrt((point.screen_x - target_x)**2 + (point.screen_y - target_y)**2 )

             errors.append(error)

        #rms of all errors
        return float(np.sqrt(np.mean(np.array(errors)**2)))


    def compute(self, task_results: dict):#calls all 7 features

        #get each task's result
        fixation_result = task_results.get("fixation")
        antisaccade_result = task_results.get("antisaccade")
        prosaccade_result = task_results.get("prosaccade")
        distractor_result = task_results.get("distractor")
        pursuit_result = task_results.get("pursuit")

        #calculate each biomarker number
        fixation_drift_rms = self._fixation_drift_rms(fixation_result)
        gaze_dispersion = self._gaze_dispersion(fixation_result)
        inhibitory_error_rate = self._inhibitory_error_rate(antisaccade_result)
        prosaccade_latency_cv = self._prosaccade_latency_cv(prosaccade_result)
        rtv_score = self._rtv_score(prosaccade_result, antisaccade_result)
        distractor_ratio = self._distractor_ratio(distractor_result)
        tracking_error_rms = self._tracking_error_rms(pursuit_result)

        #package all 7 numbers into 1
        return FeatureVector(
            fixation_drift_rms = fixation_drift_rms,
            gaze_dispersion = gaze_dispersion,
            inhibitory_error_rate = inhibitory_error_rate,
            prosaccade_latency_cv = prosaccade_latency_cv,
            rtv_score = rtv_score,
            distractor_ratio = distractor_ratio,
            tracking_error_rms = tracking_error_rms
        )
