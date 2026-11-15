import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { Costs, DEFAULT_COST_MB } from './costs.js'

const directories: string[] = []

async function directory() {
  const dir = await mkdtemp(join(tmpdir(), 'eight76-costs-'))
  directories.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
  )
})

describe('Costs', () => {
  it('uses class defaults including install and persists p90 peaks, durations, and limits', async () => {
    const file = join(await directory(), 'costs.json')
    const costs = new Costs(file)
    await costs.load()
    expect(costs.cost('projects:check', 'check')).toBe(2560)
    expect(DEFAULT_COST_MB.test).toBe(1536)
    expect(DEFAULT_COST_MB.build).toBe(3072)
    expect(DEFAULT_COST_MB.install).toBe(1024)

    for (let index = 1; index <= 10; index++) {
      await costs.record('console:typecheck', index * 500, 3789, index * 10_000)
    }
    expect(costs.cost('console:typecheck', 'check')).toBe(4500)
    expect(costs.durationMs('console:typecheck')).toBe(90_000)

    const loaded = new Costs(file)
    await loaded.load()
    expect(loaded.cost('console:typecheck', 'check')).toBe(4500)
    expect(loaded.durationMs('console:typecheck')).toBe(90_000)
    expect(loaded.limits(768)[0]).toMatchObject({
      key: 'console:typecheck',
      requiredMb: 4500,
      requiredDurationMs: 90_000,
      reason: 'console:typecheck needs 4.4 GB; this machine has 3.7 GB',
    })
  })

  it('bounds peak and duration history to 50 samples across concurrent saves', async () => {
    const file = join(await directory(), 'costs.json')
    const costs = new Costs(file)
    await Promise.all(
      Array.from({ length: 60 }, (_, index) =>
        costs.record('projects:build', index + 1, 4096, (index + 1) * 1000)
      )
    )
    const loaded = new Costs(file)
    await loaded.load()
    expect(loaded.cost('projects:build', 'build')).toBe(55)
    expect(loaded.durationMs('projects:build')).toBe(55_000)
    const stats = loaded.stats(7)
    expect(stats.keys[0]?.peaksMb).toHaveLength(50)
    expect(stats.keys[0]?.durationsMs).toHaveLength(50)
  })

  it('tracks candidate signatures and daily counters with retention pruning', async () => {
    let now = Date.UTC(2026, 4, 15, 12, 0, 0)
    const file = join(await directory(), 'costs.json')
    const costs = new Costs(file, () => now)
    await costs.load()

    await costs.record('observed:custom:run', 1800, 8192, 45_000, {
      candidateSignature: true,
    })
    await costs.recordCandidate('observed:cargo:build', 8192)
    await costs.recordPsiSample(25)
    await costs.recordPsiSample(10)
    await costs.recordWaitMs(90_000)
    await costs.recordExit75(2)

    const current = costs.stats(7)
    expect(current.totals).toMatchObject({
      waitMs: 90_000,
      waitMinutes: 1.5,
      exit75Count: 2,
      psiHighSamples: 1,
      psiTotalSamples: 2,
      psiHighShare: 0.5,
    })
    expect(current.keys.find((k) => k.key === 'observed:cargo:build')).toMatchObject({
      candidateSignature: true,
    })

    // Counters older than 90 days are pruned on flush
    now += 95 * 24 * 60 * 60 * 1000
    await costs.recordWaitMs(30_000)
    const loaded = new Costs(file, () => now)
    await loaded.load()
    expect(loaded.stats(365).daily).toHaveLength(1)
    expect(loaded.stats(365).totals.waitMs).toBe(30_000)
  })

  it('summarises keys, cannot-fit keys and daily counters for the fleet without candidate signatures', async () => {
    const now = Date.UTC(2026, 10, 14, 12, 0, 0)
    const costs = new Costs(join(await directory(), 'costs.json'), () => now)
    await costs.load()
    await costs.record('vitest:cli', 1536, 3814, 90_000)
    await costs.record('vitest:cli', 1024, 3814, 60_000)
    await costs.record('next-build', 3072, 3814, 300_000)
    await costs.record('observed:custom:run', 1800, 3814, 45_000, {
      candidateSignature: true,
    })
    await costs.recordWaitMs(90_000)
    await costs.recordExit75(2)

    const stats = costs.machineStats(7, 1024)
    expect(stats).toMatchObject({
      sinceDays: 7,
      computedAt: Math.floor(now / 1000),
      totals: { waitMinutes: 1.5, exit75Count: 2 },
      daily: [{ date: '2026-11-14', waitMinutes: 1.5, exit75Count: 2 }],
    })
    expect(stats.keys.map((entry) => entry.key)).toEqual([
      'next-build',
      'vitest:cli',
    ])
    expect(stats.keys[1]).toEqual({
      key: 'vitest:cli',
      p90PeakMb: 1536,
      p90DurationMs: 90_000,
      samples: 2,
      machineMb: 3814,
    })
    expect(stats.cannotFit.map((entry) => entry.key)).toEqual(['next-build'])
    expect(JSON.stringify(stats)).not.toContain('observed:')
  })

  it('does not silently replace an unreadable or corrupt history', async () => {
    const file = join(await directory(), 'costs.json')
    await writeFile(file, '{')
    await expect(new Costs(file).load()).rejects.toThrow()
  })
})
