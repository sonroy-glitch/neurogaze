// Local requests go through Next.js. A deployed frontend can use a separate origin.
const API_ORIGIN = (process.env.NEXT_PUBLIC_NEUROGAZE_API_URL || '').replace(/\/+$/, '')

export function gazeSocketUrl() {
  const url = new URL(`${API_ORIGIN}/api/gaze`, window.location.href)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return url.href
}

async function j(path, opts) {
  const res = await fetch(API_ORIGIN + path, opts)
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`${res.status} ${res.statusText}: ${text}`)
  }
  return res.json()
}

export const api = {
  health: () => j('/api/health'),
  config: () => j('/api/config'),
  score: (payload) =>
    j('/api/score', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  demo: (profile, platform = 'web') =>
    j(`/api/demo/${profile}?platform=${platform}`, { method: 'POST' }),
  sessions: () => j('/api/sessions'),
  session: (id) => j(`/api/sessions/${id}`),
  reportUrl: (id) => `${API_ORIGIN}/api/sessions/${id}/report.pdf`,
}
