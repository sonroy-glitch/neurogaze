from dataclasses import dataclass
from pathlib import Path

import joblib
import numpy as np

from backend.rich_features import RichFeatureExtractor

@dataclass
class FeatureInsight:
    """Human-readable interpretation of one feature's value."""
    name: str
    value: float
    z_score: float
    interpretation: str

@dataclass
class RiskScore:
    """Final output - the overall risk assessment."""
    composite_score: float
    category: str
    confidence: float
    feature_insights: list
    model_used: str
    n_valid_features: int

class AttentionClassifier:
    """Loads ML models if available, otherwise uses rule-based scoring."""

    def __init__(self, cfg):
        self.cfg = cfg
        self.normative = cfg['normative']

        self.svm_model = None
        self.rf_model = None
        self.scaler = None
        self.imputer = None
        self.feature_set = None
        self._load_models()

    def _load_models(self):
        model_dir = Path(self.cfg['model']['dir'])
        try:
            svm = joblib.load(model_dir / 'svm_model.pkl')
            rf = joblib.load(model_dir / 'rf_model.pkl')
            scaler = joblib.load(model_dir / 'scaler.pkl')
            imputer = joblib.load(model_dir / 'imputer.pkl')
        except FileNotFoundError:
            print(f"No ML models found in {model_dir} - using rule-based scoring")
            return

        feature_count = imputer.n_features_in_
        if feature_count == 7:
            self.feature_set = "task"
        elif feature_count == len(RichFeatureExtractor.FEATURE_NAMES):
            self.feature_set = "rich"
        else:
            print(f"Saved models expect {feature_count} features, which matches no known feature set - using rule-based scoring")
            return

        self.svm_model = svm
        self.rf_model = rf
        self.scaler = scaler
        self.imputer = imputer
        print(f"ML models loaded from {model_dir} ({feature_count} features)")

    def _categorize(self, score):
        if score < self.cfg['risk']['low']:
            return "low_concern"
        elif score < self.cfg['risk']['moderate']:
            return "monitor"
        elif score < self.cfg['risk']['high']:
            return "elevated_concern"
        else:
            return "high_concern"

    def _rule_based_score(self, feature_vector):
        # map FeatureVector fields to normative config keys
        feature_map = {
            "fixation_drift_rms": feature_vector.fixation_drift_rms,
            "gaze_dispersion": feature_vector.gaze_dispersion,
            "inhibitory_error_rate": feature_vector.inhibitory_error_rate,
            "saccade_latency_cv": feature_vector.prosaccade_latency_cv,
            "rtv_score": feature_vector.rtv_score,
            "distractor_ratio": feature_vector.distractor_ratio,
            "tracking_error_rms": feature_vector.tracking_error_rms,
        }

        feature_insights = []
        z_scores = []

        for name, value in feature_map.items():
            norm = self.normative[name]

            # skip missing data
            if np.isnan(value):
                feature_insights.append(FeatureInsight(
                    name=name, value=value,
                    z_score=float('nan'),
                    interpretation="No data available"
                ))
                continue

            # z-score: how many std devs away from normal?
            z = (value - norm['mean']) / norm['std']
            z_scores.append(z)

            if z > 1.0:
                interpretation = f"{name} is elevated vs typical"
            elif z < -1.0:
                interpretation = f"{name} is lower than typical"
            else:
                interpretation = f"{name} is within typical range"

            feature_insights.append(FeatureInsight(
                name=name, value=value, z_score=float(z),
                interpretation=interpretation
            ))

        n_valid = len(z_scores)

        # not enough data to score at all
        if n_valid == 0:
            return RiskScore(
                composite_score=0.0, category="insufficient_data",
                confidence=0.0, feature_insights=feature_insights,
                model_used="rules", n_valid_features=0
            )

        # composite formula from the assignment
        clipped = np.clip(z_scores, -2, 3.5)
        composite = (np.mean(clipped) + 2.0) / 5.5 * 100
        composite = float(np.clip(composite, 0, 100))

        return RiskScore(
            composite_score=composite,
            category=self._categorize(composite),
            confidence=n_valid / 7.0,
            feature_insights=feature_insights,
            model_used="rules",
            n_valid_features=n_valid
        )

    def _ml_input(self, feature_vector, gaze_df):
        if self.feature_set == "task":
            return feature_vector.to_array().reshape(1, -1)
        if self.feature_set == "rich" and gaze_df is not None and len(gaze_df) > 0:
            return np.array(RichFeatureExtractor().extract(gaze_df), dtype=float).reshape(1, -1)
        return None

    def _ml_score(self, feature_vector, X):
        X = self.imputer.transform(X)
        X_scaled = self.scaler.transform(X)

        svm_prob = self.svm_model.predict_proba(X_scaled)[0][1]
        rf_prob = self.rf_model.predict_proba(X_scaled)[0][1]

        composite = float((svm_prob + rf_prob) / 2 * 100)

        # still build feature insights via rule-based z-scores
        rule_result = self._rule_based_score(feature_vector)

        return RiskScore(
            composite_score=composite,
            category=self._categorize(composite),
            confidence=1.0,
            feature_insights=rule_result.feature_insights,
            model_used="ensemble",
            n_valid_features=rule_result.n_valid_features
        )

    def classify(self, feature_vector, gaze_df=None):
        """Main entry point - picks ML or rules depending on what's available."""
        if self.svm_model and self.rf_model and self.scaler and self.imputer:
            X = self._ml_input(feature_vector, gaze_df)
            if X is not None:
                return self._ml_score(feature_vector, X)
        return self._rule_based_score(feature_vector)
