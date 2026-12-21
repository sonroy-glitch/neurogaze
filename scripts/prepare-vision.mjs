import { copyFile, mkdir, readdir, rename, writeFile, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const vendor = fileURLToPath(new URL('../node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url))
const publicDir = fileURLToPath(new URL('../public/eyetrax/', import.meta.url))
const wasm = join(publicDir, 'wasm')
const model = join(publicDir, 'face_landmarker.task')

await mkdir(wasm, { recursive: true })
await Promise.all((await readdir(vendor)).map((file) => copyFile(join(vendor, file), join(wasm, file))))

if (!(await stat(model).catch(() => null))?.size) {
  const source = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'
  const response = await fetch(source, { signal: AbortSignal.timeout(30_000) })
  if (!response.ok) throw new Error(`Could not download the Face Landmarker model (HTTP ${response.status}).`)
  const temporary = `${model}.${process.pid}.download`
  await writeFile(temporary, Buffer.from(await response.arrayBuffer()))
  await rename(temporary, model)
}
