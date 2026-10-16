import { readFile } from 'node:fs/promises'

export type HostStatReader = (pid: number) => Promise<string>

async function procStat(pid: number): Promise<string> {
  return readFile(`/proc/${pid}/stat`, 'utf8')
}

/**
 * Walk up from the given process to the harness host that owns this
 * session. Matches the exact harness command name and versioned binary
 * variants: Linux comm truncates to 15 chars, so a Muse host appears as
 * `muse-bin-1.4.9`, never exactly `muse`. An ancestry hit alone never
 * proves observation; callers still verify session identity and the log.
 */
export async function findOwningHostPid(
  harness: 'codex' | 'muse',
  startPid: number = process.ppid,
  readStat: HostStatReader = procStat
): Promise<number | null> {
  let pid = startPid
  for (let depth = 0; depth < 12 && pid > 1; depth++) {
    const fields = await readStat(pid)
    const end = fields.lastIndexOf(')')
    const command = fields.slice(fields.indexOf('(') + 1, end)
    if (command === harness || command.startsWith(`${harness}-`)) return pid
    pid = Number(fields.slice(end + 2).split(' ')[1])
  }
  return null
}
