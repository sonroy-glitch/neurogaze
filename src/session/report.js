import { catStyle, FEATURE_LABEL } from '../util.js'

export async function createReport(session) {
  const { PDFDocument, StandardFonts } = await import('pdf-lib')
  const pdf = await PDFDocument.create()
  pdf.setTitle('NeuroGaze Attention Screening Report')
  const page = pdf.addPage([612, 792])
  const normal = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const { risk } = session

  page.drawText('NeuroGaze Attention Screening Report', { x: 50, y: 732, size: 20, font: bold })
  page.drawText(`Session ID: ${session.session_id}`, { x: 50, y: 702, size: 12, font: normal })
  page.drawText(`${Math.round(risk.composite_score)} / 100`, { x: 50, y: 642, size: 36, font: bold })
  page.drawText(catStyle(risk.category).label, { x: 50, y: 612, size: 16, font: normal })

  const columns = [50, 250, 350]
  const drawRow = (cells, y, font) => cells.forEach((text, i) => {
    page.drawText(text, { x: columns[i], y, size: 11, font })
  })
  drawRow(['Biomarker', 'Value', 'Deviation (z)'], 562, bold)
  risk.feature_insights.forEach((insight, i) => drawRow([
    FEATURE_LABEL[insight.name] || insight.name,
    insight.value?.toFixed(3) ?? 'Unavailable',
    insight.value == null ? 'Unavailable' : insight.z_score.toFixed(2),
  ], 542 - i * 18, normal))

  page.drawText('This automated screening report is illustrative. Consult a licensed professional for evaluation.',
    { x: 50, y: 60, size: 9, font: normal })
  return pdf.save()
}

export async function downloadReport(session) {
  const contents = await createReport(session)
  const url = URL.createObjectURL(new Blob([contents], { type: 'application/pdf' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `neurogaze-${session.session_id}.pdf`
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
