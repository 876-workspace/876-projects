/** One process's identity from procfs, light enough for a waiting heavy job. */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export type ParsedProcessStat = {
  name: string
  state: string
  parent: number
  cpuTicks: number
  startTime: string
  rssPages: number
}

/** Linux stat fields after comm: state, ppid, …, utime, stime, …, starttime, …, rss. */
export function parseProcessStat(text: string): ParsedProcessStat {
  const open = text.indexOf('(')
  const close = text.lastIndexOf(')')
  const name = open >= 0 && close > open ? text.slice(open + 1, close) : ''
  const fields = text
    .slice(close + 2)
    .trim()
    .split(/\s+/)
  const utime = Number(fields[11] ?? 0)
  const stime = Number(fields[12] ?? 0)
  return {
    name,
    state: fields[0] ?? '',
    parent: Number(fields[1]),
    cpuTicks:
      (Number.isFinite(utime) ? utime : 0) +
      (Number.isFinite(stime) ? stime : 0),
    startTime: fields[19] ?? '',
    rssPages: Number(fields[21] ?? 0),
  }
}

/** True while pid exists with the exact startTime and is not a zombie. */
export async function isHolderAlive(
  pid: number,
  startTime: string,
  proc = '/proc'
): Promise<boolean> {
  if (!Number.isSafeInteger(pid) || pid <= 0 || !startTime) return false
  try {
    const stat = parseProcessStat(
      await readFile(join(proc, String(pid), 'stat'), 'utf8')
    )
    return stat.state !== 'Z' && stat.startTime === startTime
  } catch {
    return false
  }
}
