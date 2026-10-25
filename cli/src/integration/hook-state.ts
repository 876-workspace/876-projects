import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export interface SessionState {
  sessionId?: string
  harness: string
  model?: string
  effort?: string
  /** Child 876 sessions keyed by the harness subagent id. */
  children?: Record<string, string>
}

export function sessionsDir(homeDir: string): string {
  return join(homeDir, '.876', 'sessions')
}

const safe = (id: string) => id.replace(/[^A-Za-z0-9._-]/g, '_')

export async function readState(
  homeDir: string,
  nativeId: string
): Promise<SessionState | null> {
  try {
    const v: unknown = JSON.parse(
      await readFile(join(sessionsDir(homeDir), `${safe(nativeId)}.json`), 'utf8')
    )
    return typeof v === 'object' && v !== null ? (v as SessionState) : null
  } catch {
    return null
  }
}

export async function writeState(
  homeDir: string,
  nativeId: string,
  state: SessionState
): Promise<void> {
  const dir = sessionsDir(homeDir)
  await mkdir(dir, { recursive: true })
  const file = join(dir, `${safe(nativeId)}.json`)
  const tmp = `${file}.${process.pid}.tmp`
  await writeFile(tmp, `${JSON.stringify(state)}\n`, 'utf8')
  await rename(tmp, file)
}

export async function removeState(
  homeDir: string,
  nativeId: string
): Promise<void> {
  await rm(join(sessionsDir(homeDir), `${safe(nativeId)}.json`), {
    force: true,
  })
}
