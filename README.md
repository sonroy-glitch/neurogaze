# NeuroGaze on Next.js

NeuroGaze runs gaze tracking, calibration, screening, history, and PDF export in one Next.js app. Webcam frames and gaze samples are processed in the browser. Session history stores results in browser storage, so each browser has its own history.

## Run locally

Use Node.js 20.9 or newer. From this directory, run:

```bash
npm ci
npm run dev
```

Open [NeuroGaze](http://localhost:3000). The first build or dev run downloads the pinned Face Landmarker model and stages the matching WebAssembly files under `public/eyetrax`. The Next.js app serves those assets.

## Deploy

Deploy this directory as a Next.js project. Vercel uses its standard Next.js build command. Live tracking requires HTTPS or localhost for camera access.

```bash
npm run build
npm start
```

The frontend ports EyeTrax 0.4.0's landmark normalization, blink detection, and standardized ridge calibration to JavaScript. It uses MediaPipe Face Landmarker to supply the same iris and face landmarks on-device. The scoring rules are those used by the previous web flow. Sessions from the previous server are stored separately.

[EyeTrax source and MIT license](https://github.com/ck-zhang/EyeTrax) · [MediaPipe Face Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker)
