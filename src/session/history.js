const PREFIX = 'neurogaze.session.'
const LIMIT = 100

function readSessions() {
  return Object.keys(localStorage)
    .filter((key) => key.startsWith(PREFIX))
    .flatMap((key) => {
      try {
        const session = JSON.parse(localStorage.getItem(key))
        return session?.created_at && session?.risk && session.session_id ? [session] : []
      } catch {
        return []
      }
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
}

export function saveSession(session) {
  localStorage.setItem(PREFIX + session.session_id, JSON.stringify(session))
  for (const older of readSessions().slice(LIMIT)) {
    localStorage.removeItem(PREFIX + older.session_id)
  }
}

export function listSessions() {
  return readSessions().slice(0, LIMIT)
}
