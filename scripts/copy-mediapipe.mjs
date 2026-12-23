// Self-hosts the MediaPipe WASM runtime so the app never touches a CDN.
import { copyFile, mkdir, access } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const from = path.join(root, 'node_modules/@mediapipe/tasks-vision/wasm')
const to = path.join(root, 'public/mediapipe/wasm')

await mkdir(to, { recursive: true })
for (const file of ['vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm']) {
  await copyFile(path.join(from, file), path.join(to, file))
}

const model = path.join(root, 'public/mediapipe/hand_landmarker.task')
await access(model).catch(() => {
  console.error(
    `Missing ${model}\nDownload it from https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
  )
  process.exit(1)
})
