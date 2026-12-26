import { randomUUID } from 'node:crypto'
import { link, readFile, rm, writeFile } from 'node:fs/promises'

import { processStartTime } from '@876/projects/agent-lineage'

import { isProcessAlive } from './watcher.js'

export type LockRecord = { pid: number; startTime: string | null }

/** Reads the process identity written by acquireLock. */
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

export async function ownsDaemonLock(file: string, owner: LockRecord) {
  const current = await readLock(file)
  return current?.pid === owner.pid && current.startTime === owner.startTime
}

/** A service manager may have already started a successor during shutdown. */
export async function releaseDaemon(
  paths: { lock: string; socket: string },
  owner: LockRecord
) {
  if (!(await ownsDaemonLock(paths.lock, owner))) return
  await rm(paths.socket, { force: true })
  await rm(paths.lock, { force: true })
}

/** Claims a local process lock. False when a live process holds it. */
export async function acquireLock(file: string): Promise<boolean> {
  const record: LockRecord = {
    pid: process.pid,
    startTime: await processStartTime(process.pid),
  }
  const pending = `${file}.${process.pid}.${randomUUID()}.tmp`
  // Publish the complete identity atomically so a contender never sees an
  // empty lock file while its live owner is still writing it.
  await writeFile(pending, JSON.stringify(record), { flag: 'wx', mode: 0o600 })
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await link(pending, file)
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
  } finally {
    await rm(pending, { force: true })
  }
}
