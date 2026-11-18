import { readFile, rm, writeFile } from 'node:fs/promises'

import { processStartTime } from '@876/projects/agent-lineage'

import { isProcessAlive } from './watcher.js'

export type LockRecord = { pid: number; startTime: string | null }

/** Reads `daemon.lock`; null when missing or malformed. */
export async function readLock(file: string): Promise<LockRecord | null> {
  try {
    const raw = JSON.parse(await readFile(file, 'utf8')) as Partial<LockRecord>
    if (!Number.isSafeInteger(raw.pid) || (raw.pid ?? 0) <= 0) return null
    return {
      pid: raw.pid!,
      startTime: typeof raw.startTime === 'string' ? raw.startTime : null,
    }
  } catch {
    return null
  }
}

/** Takes `daemon.lock`; false when a live instance already holds it. */
export async function acquireLock(file: string): Promise<boolean> {
  const record: LockRecord = {
    pid: process.pid,
    startTime: await processStartTime(process.pid),
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await writeFile(file, JSON.stringify(record), { flag: 'wx', mode: 0o600 })
      return true
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
    const holder = await readLock(file)
    if (holder && (await isProcessAlive(holder.pid, holder.startTime)))
      return false
    await rm(file, { force: true })
  }
  return false
}
