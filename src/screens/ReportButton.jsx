import { useState } from 'react'
import { downloadReport } from '../session/report.js'

export default function ReportButton({ session, className = 'btn', children }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)

  async function download() {
    setBusy(true)
    setError(false)
    try {
      await downloadReport(session)
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button className={className} type="button" onClick={download} disabled={busy}>
        {busy ? 'Preparing PDF…' : children}
      </button>
      {error && <span className="err" role="alert">Could not download the PDF.</span>}
    </>
  )
}
