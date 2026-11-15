import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Costs, DEFAULT_COST_MB, processTreeRssMb } from './costs.js'

const directories: string[] = []
async function directory() { const dir = await mkdtemp(join(tmpdir(), 'eight76-costs-')); directories.push(dir); return dir }
afterEach(async () => { await Promise.all(directories.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))) })

describe('Costs', () => {
  it('uses class defaults and persists the p90 of per-job peaks with learned limits', async () => {
    const file = join(await directory(), 'costs.json')
    const costs = new Costs(file)
    await costs.load()
    expect(costs.cost('projects:check', 'check')).toBe(2560)
    expect(DEFAULT_COST_MB.test).toBe(1536)
    expect(DEFAULT_COST_MB.build).toBe(3072)
    for (let index = 1; index <= 10; index++) await costs.record('console:typecheck', index * 500, 3789)
    expect(costs.cost('console:typecheck', 'check')).toBe(4500)
    const loaded = new Costs(file)
    await loaded.load()
    expect(loaded.cost('console:typecheck', 'check')).toBe(4500)
    expect(loaded.limits(768)[0]).toMatchObject({ key: 'console:typecheck', requiredMb: 4500,
      reason: 'console:typecheck needs 4.4 GB; this machine has 3.7 GB' })
  })
  it('serializes concurrent saves and bounds history', async () => {
    const file = join(await directory(), 'costs.json')
    const costs = new Costs(file)
    await Promise.all(Array.from({ length: 60 }, (_, index) => costs.record('projects:build', index + 1, 4096)))
    const loaded = new Costs(file)
    await loaded.load()
    expect(loaded.cost('projects:build', 'build')).toBe(55)
    expect(loaded.limits(4096)[0]?.peaksMb).toHaveLength(50)
  })
  it('does not silently replace an unreadable or corrupt history', async () => {
    const file = join(await directory(), 'costs.json')
    await writeFile(file, '{')
    await expect(new Costs(file).load()).rejects.toThrow()
  })
})

describe('process tree sampling', () => {
  it('sums children and grandchildren, ignores other trees and reused pids', async () => {
    const proc = await directory()
    for (const [pid, parent, pages, start] of [[100, 1, 100, 10], [101, 100, 200, 11], [102, 101, 300, 12], [200, 1, 999, 20]]) {
      const fields = Array(22).fill('0')
      fields[0] = 'S'; fields[1] = String(parent); fields[19] = String(start); fields[21] = String(pages)
      await mkdir(join(proc, String(pid)))
      await writeFile(join(proc, String(pid), 'stat'), `${pid} (node (worker)) ${fields.join(' ')}`)
      await writeFile(join(proc, String(pid), 'status'), `VmRSS: ${pages! * 4} kB\n`)
    }
    expect(await processTreeRssMb(100, '10', proc)).toBe(600 * 4096 / 1024 / 1024)
    expect(await processTreeRssMb(100, '9', proc)).toBe(0)
  })
})
