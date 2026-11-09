import { readFile, rm, writeFile } from 'node:fs/promises'

import { processStartTime } from '@876/projects/agent-lineage'

import { isProcessAlive } from './watcher.js'

type LockRecord = { pid: number; startTime: string | null }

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
    try {
      const holder: LockRecord = JSON.parse(await readFile(file, 'utf8'))
      if (await isProcessAlive(holder.pid, holder.startTime)) return false
    } catch {
      /* An unreadable lock is stale. */
    }
    await rm(file, { force: true })
  }
  return false
}
