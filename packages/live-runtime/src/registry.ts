import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * Native-session registry record (§9). Identity and location only: no
 * prompts, reasoning, tool payloads, or secrets are ever stored here.
 */
export type NativeSessionRecord = {
  harness: string
  externalSessionId: string
  /** Verified native log/config location for this session. */
  location: string
  /** Host identity that validated the record. */
  hostIdentity: string
  lastValidated: number
  adapterVersion: string
}

function recordPath(baseDir: string, harness: string, id: string): string {
  return join(baseDir, 'native-sessions', harness, `${id}.json`)
}

function isRecord(value: unknown, id: string): value is NativeSessionRecord {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return (
    typeof record['harness'] === 'string' &&
    record['externalSessionId'] === id &&
    typeof record['location'] === 'string' &&
    typeof record['hostIdentity'] === 'string' &&
    typeof record['lastValidated'] === 'number' &&
    typeof record['adapterVersion'] === 'string'
  )
}

export async function writeSessionRecord(
  baseDir: string,
  record: NativeSessionRecord
): Promise<void> {
  const path = recordPath(baseDir, record.harness, record.externalSessionId)
  await mkdir(join(baseDir, 'native-sessions', record.harness), {
    recursive: true,
  })
  await writeFile(path, JSON.stringify(record, null, 2))
}

/**
 * Exact registry lookup. The stored id must equal the requested id; a
 * neighboring session never validates another.
 */
export async function readSessionRecord(
  baseDir: string,
  harness: string,
  id: string
): Promise<NativeSessionRecord | null> {
  let raw: string
  try {
    raw = await readFile(recordPath(baseDir, harness, id), 'utf8')
  } catch {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    return isRecord(parsed, id) ? parsed : null
  } catch {
    return null
  }
}

/**
 * Bounded exact-session search: scans only this harness registry for the
 * exact id (a stale path fallback), never "today's directory" guessing.
 */
export async function findSessionRecord(
  baseDir: string,
  harness: string,
  id: string
): Promise<NativeSessionRecord | null> {
  const direct = await readSessionRecord(baseDir, harness, id)
  if (direct) return direct
  let entries: string[]
  try {
    entries = await readdir(join(baseDir, 'native-sessions', harness))
  } catch {
    return null
  }
  for (const entry of entries) {
    if (!entry.endsWith('.json')) continue
    const candidate = await readSessionRecord(
      baseDir,
      harness,
      entry.slice(0, -'.json'.length)
    )
    if (candidate && candidate.externalSessionId === id) return candidate
  }
  return null
}
