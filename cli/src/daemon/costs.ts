import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import type { HeavyClass } from '@876/projects/agent-daemon'

export const DEFAULT_COST_MB: Record<HeavyClass, number> = {
  check: 2560,
  test: 1536,
  build: 3072,
  deploy: 3072,
  migrate: 1536,
}

type CostRecord = { peaksMb: number[]; requiredMb: number; machineMb: number }

/** Retains a bounded history of per-job peaks, never command arguments. */
export class Costs {
  private records: Record<string, CostRecord> = {}
  private writing = Promise.resolve()

  constructor(private readonly file: string) {}

  async load() {
    try {
      const records = JSON.parse(await readFile(this.file, 'utf8')) as Record<string, CostRecord>
      for (const [key, record] of Object.entries(records)) {
        if (Array.isArray(record.peaksMb) && record.peaksMb.every((n) => Number.isFinite(n) && n > 0)
          && Number.isFinite(record.requiredMb) && Number.isFinite(record.machineMb))
          this.records[key] = record
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }

  cost(key: string, jobClass: HeavyClass) {
    return this.records[key]?.requiredMb || DEFAULT_COST_MB[jobClass]
  }

  async record(key: string, peakMb: number, machineMb: number) {
    if (!(peakMb > 0)) return
    const peaksMb = [...(this.records[key]?.peaksMb ?? []), Math.ceil(peakMb)].slice(-50)
    const sorted = [...peaksMb].sort((a, b) => a - b)
    this.records[key] = { peaksMb, requiredMb: sorted[Math.ceil(sorted.length * 0.9) - 1]!, machineMb }
    const json = JSON.stringify(this.records)
    const write = this.writing.then(async () => {
      await mkdir(dirname(this.file), { recursive: true, mode: 0o700 })
      await writeFile(`${this.file}.tmp`, json, { mode: 0o600 })
      await rename(`${this.file}.tmp`, this.file)
    })
    this.writing = write.catch(() => undefined)
    await write
  }

  limits(reserveMb: number) {
    return Object.entries(this.records).filter(([, value]) => value.requiredMb > value.machineMb - reserveMb)
      .map(([key, value]) => ({ key, ...value,
        reason: `${key} needs ${(value.requiredMb / 1024).toFixed(1)} GB; this machine has ${(value.machineMb / 1024).toFixed(1)} GB`,
      }))
  }
}

/** Linux stat fields after comm: state, ppid, …, starttime. */
export function parseProcessStat(text: string) {
  const fields = text.slice(text.lastIndexOf(')') + 2).trim().split(/\s+/)
  return { parent: Number(fields[1]), startTime: fields[19] }
}

/** Read the tree from procfs, including grandchildren, without spawning ps. */
export async function processTreeRssMb(pid: number, startTime: string, proc = '/proc') {
  const rows = new Map<number, ReturnType<typeof parseProcessStat> & { rssMb: number }>()
  for (const name of await readdir(proc)) {
    if (!/^\d+$/.test(name)) continue
    try {
      const stat = parseProcessStat(await readFile(join(proc, name, 'stat'), 'utf8'))
      const status = await readFile(join(proc, name, 'status'), 'utf8')
      rows.set(Number(name), { ...stat, rssMb: Number(/^VmRSS:\s+(\d+) kB/m.exec(status)?.[1] ?? 0) / 1024 })
    }
    catch { /* Processes may exit during a scan. */ }
  }
  if (rows.get(pid)?.startTime !== startTime) return 0
  const descendants = new Set([pid])
  let changed = true
  while (changed) {
    changed = false
    for (const [id, row] of rows)
      if (!descendants.has(id) && descendants.has(row.parent)) { descendants.add(id); changed = true }
  }
  return [...descendants].reduce((sum, id) => sum + Math.max(0, rows.get(id)?.rssMb ?? 0), 0)
}
