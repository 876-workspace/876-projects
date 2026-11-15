import { readFile, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

import {
  parseNativeRef,
  pidRegistryDir,
  processStartTime,
  type PidEntry,
} from '@876/projects/agent-lineage'

/** True while the pid is the same process (start time) and not a zombie. */
export async function isProcessAlive(
  pid: number,
  startTime: string | null
): Promise<boolean> {
  try {
    process.kill(pid, 0)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EPERM') return false
  }
  if (startTime !== null && (await processStartTime(pid)) !== startTime)
    return false
  try {
    const stat = await readFile(`/proc/${pid}/stat`, 'utf8')
    return (
      stat.slice(stat.lastIndexOf(')') + 2, stat.lastIndexOf(')') + 3) !== 'Z'
    )
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      try {
        process.kill(pid, 0)
        return true
      } catch (killError) {
        return (killError as NodeJS.ErrnoException).code === 'EPERM'
      }
    }
    return true
  }
}

/**
 * Entries registered by harness hooks. Unlike `readPidEntry` this never
 * deletes the file of a dead process: the daemon must see that exit first.
 */
export async function scanPidRegistry(homeDir: string): Promise<PidEntry[]> {
  const dir = pidRegistryDir(homeDir)
  const entries: PidEntry[] = []
  for (const name of await readdir(dir).catch(() => [] as string[])) {
    if (!name.endsWith('.json')) continue
    try {
      const entry: PidEntry = JSON.parse(
        await readFile(join(dir, name), 'utf8')
      )
      if (
        Number.isSafeInteger(entry.pid) &&
        entry.startTime &&
        parseNativeRef(entry.nativeRef)
      )
        entries.push(entry)
    } catch {
      await rm(join(dir, name), { force: true })
    }
  }
  return entries
}
