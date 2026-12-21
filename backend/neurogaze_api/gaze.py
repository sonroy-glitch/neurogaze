"""EyeTrax calibration and inference for a browser camera stream."""

import io
import logging
import os
from shutil import copyfileobj
from threading import Lock
from typing import Annotated
from urllib.request import urlopen

import numpy as np
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from PIL import Image, UnidentifiedImageError
from pydantic import Field, TypeAdapter, ValidationError
from starlette.concurrency import run_in_threadpool

from .runtime import ON_VERCEL, TEMP_DATA_DIR

router = APIRouter()
logger = logging.getLogger(__name__)
_INIT_LOCK = Lock()
_POINT_COUNT = 9
_NO_TARGET = 255
_MIN_SAMPLES = 4
_MAX_SAMPLES = 30
_FACE_MODEL_URL = (
    "https://storage.googleapis.com/mediapipe-models/"
    "face_landmarker/face_landmarker/float16/1/face_landmarker.task"
)
_Coordinate = Annotated[float, Field(ge=0, le=1)]
_TARGETS = TypeAdapter(
    Annotated[
        list[tuple[_Coordinate, _Coordinate]],
        Field(min_length=_POINT_COUNT, max_length=_POINT_COUNT),
    ]
)


def _create_estimator():
    from eyetrax import GazeEstimator

    # EyeTrax may populate a shared model cache on the first connection.
    with _INIT_LOCK:
        if ON_VERCEL and not os.environ.get("EYETRAX_FACE_LANDMARKER_MODEL"):
            # The deployment filesystem is read-only. Cache the model in /tmp.
            model = TEMP_DATA_DIR / "face_landmarker.task"
            if not model.exists():
                model.parent.mkdir(parents=True, exist_ok=True)
                partial = model.with_suffix(".partial")
                try:
                    with urlopen(_FACE_MODEL_URL, timeout=20) as response, partial.open("wb") as output:
                        copyfileobj(response, output)
                    partial.replace(model)
                finally:
                    partial.unlink(missing_ok=True)
            return GazeEstimator(face_landmarker_model=model)
        return GazeEstimator()


def _decode_frame(jpeg):
    if len(jpeg) > 256 * 1024:
        raise ValueError("Webcam frame is too large.")
    try:
        with Image.open(io.BytesIO(jpeg), formats=["JPEG"]) as image:
            if max(image.size) > 640:
                raise ValueError("Webcam frame exceeds the supported resolution.")
            rgb = np.asarray(image.convert("RGB"))
            return np.ascontiguousarray(rgb[:, :, ::-1])  # EyeTrax expects BGR.
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as error:
        raise ValueError("Could not decode the webcam frame.") from error


class GazeSession:
    def __init__(self, estimator):
        self.estimator = estimator
        self.samples = [[] for _ in range(_POINT_COUNT)]
        self.trained = False

    def frame(self, packet):
        # A one-byte point index precedes the JPEG. 255 means no calibration target.
        if not packet or (packet[0] >= _POINT_COUNT and packet[0] != _NO_TARGET):
            raise ValueError("Invalid webcam frame header.")
        point = packet[0]
        features, blink = self.estimator.extract_features(_decode_frame(packet[1:]))
        result = {"faceVisible": features is not None}
        valid = features is not None and not blink and np.isfinite(features).all()

        if self.trained and valid:
            x, y = self.estimator.predict(np.asarray([features]))[0]
            if np.isfinite([x, y]).all():
                result.update(x=float(x), y=float(y))
        elif not self.trained and point != _NO_TARGET:
            samples = self.samples[point]
            if valid and len(samples) < _MAX_SAMPLES:
                samples.append(features)
            result["samples"] = len(samples)
        return result

    def train(self, message):
        if self.trained:
            raise ValueError("EyeTrax is already calibrated.")
        try:
            targets = _TARGETS.validate_json(message)
        except ValidationError as error:
            raise ValueError("Invalid EyeTrax calibration targets.") from error
        if len(set(targets)) != _POINT_COUNT or any(len(group) < _MIN_SAMPLES for group in self.samples):
            raise ValueError("EyeTrax needs clear samples from all nine calibration points.")

        features = np.concatenate(self.samples)
        labels = np.repeat(targets, [len(group) for group in self.samples], axis=0)
        self.estimator.train(features, labels)
        self.samples.clear()
        self.trained = True


@router.websocket("/api/gaze")
async def track_gaze(socket: WebSocket):
    await socket.accept()
    estimator = None
    try:
        estimator = await run_in_threadpool(_create_estimator)
        session = GazeSession(estimator)
        await socket.send_json({"ready": True})
        while True:
            message = await socket.receive()
            if message["type"] == "websocket.disconnect":
                return
            if message.get("bytes") is not None:
                result = await run_in_threadpool(session.frame, message["bytes"])
            else:
                await run_in_threadpool(session.train, message.get("text") or "")
                result = {"trained": True}
            await socket.send_json(result)
    except WebSocketDisconnect:
        pass
    except Exception as error:
        if isinstance(error, ValueError):
            detail = str(error)
        else:
            logger.exception("EyeTrax session failed")
            detail = "EyeTrax failed on the server. Check the backend logs."
        try:
            await socket.send_json({"error": detail})
            await socket.close(code=1011)
        except (WebSocketDisconnect, RuntimeError):
            pass
    finally:
        if estimator is not None:
            await run_in_threadpool(estimator.close)
