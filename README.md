# NeuroGaze on Next.js

This project includes the Next.js frontend and the FastAPI backend that runs EyeTrax. The browser uses one origin for the screens, HTTP API, and live gaze WebSocket.

## Local setup

Use Node.js 20.9 or newer and Python 3.12. From `web-next`, run:

```bash
npm ci
python3.12 -m venv .venv
./.venv/bin/python -m pip install -r backend/requirements.txt
npm run dev
```

Open [NeuroGaze](http://127.0.0.1:3000). `npm run dev` starts both servers, with FastAPI listening on `127.0.0.1:8765`. EyeTrax downloads and caches its face-landmark model on first use when the model is missing.

## Production build

```bash
npm run build
npm start
```

Both processes run on the same host. A reverse proxy serving the app over HTTPS should forward WebSocket upgrades for `/api/gaze`. Set `NEUROGAZE_BACKEND_PORT` to use a different internal port and use the same value at build and runtime. Set `NEUROGAZE_PYTHON` if the Python environment lives outside `.venv`.

Session history defaults to `data/neurogaze.db` inside `web-next`. Use `NEUROGAZE_DB` with an absolute path to use an existing session database.
