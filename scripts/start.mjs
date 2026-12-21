import { spawn } from 'node:child_process'
import { access } from 'node:fs/promises'
import { platform } from 'node:process'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { backendOrigin, backendPort } from '../next.config.mjs'

const projectDir = fileURLToPath(new URL('../', import.meta.url))
const interpreter = platform === 'win32' ? '../.venv/Scripts/python.exe' : '../.venv/bin/python'
const python = process.env.NEUROGAZE_PYTHON || fileURLToPath(new URL(interpreter, import.meta.url))
const next = fileURLToPath(new URL('../node_modules/next/dist/bin/next', import.meta.url))
const [mode, ...nextOptions] = process.argv.slice(2)
const children = new Set()
let stopping = false

function stop(exitCode) {
  if (stopping) return
  stopping = true
  process.exitCode = exitCode
  for (const child of children) child.kill('SIGTERM')
}

function launch(name, command, args) {
  const child = spawn(command, args, { cwd: projectDir, stdio: 'inherit' })
  children.add(child)
  child.once('error', (error) => {
    console.error(`Could not start ${name}: ${error.message}`)
    stop(1)
  })
  child.once('exit', (code, signal) => {
    children.delete(child)
    if (stopping) return
    console.error(`${name} exited (${signal || code}).`)
    stop(code || 1)
  })
}

async function waitForBackend() {
  const deadline = Date.now() + 45_000
  while (!stopping && Date.now() < deadline) {
    try {
      const response = await fetch(`${backendOrigin}/api/health`, { signal: AbortSignal.timeout(1000) })
      if (response.ok && (await response.json()).status === 'ok') return
    } catch {
      // Uvicorn may still be loading the scoring models.
    }
    await sleep(200)
  }
  if (!stopping) throw new Error(`FastAPI did not become ready on port ${backendPort}.`)
}

process.once('SIGINT', () => stop(130))
process.once('SIGTERM', () => stop(143))

try {
  if (!process.env.NEUROGAZE_PYTHON) {
    await access(python).catch(() => {
      throw new Error('Create the local Python .venv and install backend/requirements.txt. See README.md.')
    })
  }
  launch('FastAPI', python, ['-u', '-m', 'uvicorn', 'backend.main:app', '--host', '127.0.0.1', '--port', backendPort])
  await waitForBackend()
  if (!stopping) launch('Next.js', process.execPath, [next, mode, '--hostname', '127.0.0.1', ...nextOptions])
} catch (error) {
  console.error(error.message)
  stop(1)
}
