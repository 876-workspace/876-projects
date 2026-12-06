import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'

export const MODELS_DEV_SNAPSHOT_FILENAME = 'models-dev.snapshot.json.gz'

export function resolveModelsDevSnapshotPath(): string {
  const candidates = [
    new URL(`./${MODELS_DEV_SNAPSHOT_FILENAME}`, import.meta.url),
    new URL(
      `../src/modules/ai-catalog/sources/${MODELS_DEV_SNAPSHOT_FILENAME}`,
      import.meta.url
    ),
  ]
  for (const url of candidates) {
    const path = fileURLToPath(url)
    if (existsSync(path)) return path
  }
  return fileURLToPath(candidates[0]!)
}

export async function loadModelsDevSnapshot(
  snapshotPath: string = resolveModelsDevSnapshotPath()
): Promise<unknown> {
  const compressed = await readFile(snapshotPath)
  const raw = gunzipSync(compressed).toString('utf8')
  return JSON.parse(raw) as unknown
}
