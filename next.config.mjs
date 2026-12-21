import { fileURLToPath } from 'node:url'

export const backendPort = process.env.NEUROGAZE_BACKEND_PORT || '8765'
export const backendOrigin = `http://127.0.0.1:${backendPort}`

export default {
  turbopack: { root: fileURLToPath(new URL('.', import.meta.url)) },
  async rewrites() {
    if (process.env.NEXT_PUBLIC_NEUROGAZE_API_URL) return []
    return [
      { source: '/api/:path*', destination: `${backendOrigin}/api/:path*` },
    ]
  },
}
