import '../styles.css'

export const metadata = {
  title: 'NeuroGaze — Attention Screening',
  description: 'Webcam-based attention screening with EyeTrax.',
}

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
