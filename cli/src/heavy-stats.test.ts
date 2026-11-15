import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { daemonPaths } from '@876/projects/agent-daemon'

import { Costs } from './daemon/costs.js'
import {
  commandHeavyStats,
  formatHeavyStats,
  parseHeavyStatsArgs,
} from './heavy-stats.js'

const tempDirs: string[] = []

async function createTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'heavy-stats-'))
  tempDirs.push(dir)
  return dir
}

describe('heavy stats CLI', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    await Promise.all(
      tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
    )
  })

  it('parses default and explicit --since options and rejects invalid input', () => {
    expect(parseHeavyStatsArgs([])).toEqual({ sinceDays: 7, json: false })
    expect(parseHeavyStatsArgs(['--since', '14d'])).toEqual({
      sinceDays: 14,
      json: false,
    })
    expect(parseHeavyStatsArgs(['--since=36h', '--json'])).toEqual({
      sinceDays: 2,
      json: true,
    })
    expect(parseHeavyStatsArgs(['--since', '24h'])).toEqual({
      sinceDays: 1,
      json: false,
    })

    for (const invalid of [
      ['--since'],
      ['--since='],
      ['--since', '0d'],
      ['--since', '-3d'],
      ['--since', '366d'],
      ['--since', '2w'],
      ['--since', '7d', '--since', '14d'],
      ['--since', '7d\0--json'],
      ['--unknown'],
      ['extra-arg'],
    ]) {
      expect(() => parseHeavyStatsArgs(invalid)).toThrow()
    }
  })

  it('returns exit 1 cleanly when args are invalid or costs.json is corrupt', async () => {
    const dir = await createTempDir()
    const costsFile = join(dir, 'costs.json')
    await writeFile(costsFile, '{not valid json', 'utf8')
    const out = { log: vi.fn() }
    const env = {
      homeDir: dir,
      pathDirs: [],
      platform: 'linux' as const,
      pathSeparator: ':',
    }

    const badArgCode = await commandHeavyStats(env, out, ['--since', 'bad'], {
      costsFile,
    })
    const corruptCode = await commandHeavyStats(env, out, [], { costsFile })

    expect(badArgCode).toBe(1)
    expect(out.log.mock.calls[0]?.[0]).toContain('Invalid --since duration')
    expect(corruptCode).toBe(1)
    expect(out.log.mock.calls[1]?.[0]).toContain('Failed to load heavy stats:')
  })

  it('handles missing costs.json gracefully with zero totals', async () => {
    const dir = await createTempDir()
    const out = { log: vi.fn() }
    const env = {
      homeDir: dir,
      pathDirs: [],
      platform: 'linux' as const,
      pathSeparator: ':',
    }
    vi.stubEnv('PROJECTS_DAEMON_DIR', '')

    const code = await commandHeavyStats(env, out, [])

    expect(code).toBe(0)
    expect(out.log).toHaveBeenCalledOnce()
    const text = out.log.mock.calls[0]![0] as string
    expect(text).toContain('Heavy work stats (last 7d)')
    expect(text).toContain('Keys (0):')
    expect(text).toContain('Cannot-fit keys (0):')
    expect(text).toContain('Totals (7d): wait=0m (0m/day), exit75=0, psi>=20=0.0% (0/0)')
    expect(text).toContain('Candidate observed signatures (0):')
  })

  it('formats per-key p90 metrics, cannot-fit limits, daily counters, PSI share, and candidate signatures', async () => {
    const dir = await createTempDir()
    const costsFile = join(dir, 'costs.json')
    let nowMs = Date.parse('2026-11-10T12:00:00.000Z')
    const costs = new Costs(costsFile, () => nowMs)

    await costs.record('api:test', 1536, 8192, 45_000)
    await costs.record('web:build', 7373, 8192, 135_000)
    await costs.recordCandidate('observed:node:vitest', 8192)
    await costs.record('observed:cargo:test', 2048, 8192, 62_000, {
      candidateSignature: true,
    })

    // Day 2026-11-10: old day (outside --since 3d when now is 2026-11-14)
    await costs.recordWaitMs(600_000)
    await costs.recordExit75(1)

    // Day 2026-11-13
    nowMs = Date.parse('2026-11-13T10:00:00.000Z')
    await costs.recordWaitMs(2_160_000) // 36m
    await costs.recordExit75(2)
    for (let index = 0; index < 15; index += 1) {
      await costs.recordPsiSample(5)
    }
    for (let index = 0; index < 5; index += 1) {
      await costs.recordPsiSample(25)
    }

    // Day 2026-11-14
    nowMs = Date.parse('2026-11-14T15:00:00.000Z')
    await costs.recordWaitMs(300_000) // 5m
    await costs.recordPsiSample(30)
    await costs.recordPsiSample(10)

    const out = { log: vi.fn() }
    const env = {
      homeDir: dir,
      pathDirs: [],
      platform: 'linux' as const,
      pathSeparator: ':',
    }

    const code = await commandHeavyStats(env, out, ['--since', '3d'], {
      costsFile,
      reserveMb: 1536,
      now: () => Date.parse('2026-11-14T18:00:00.000Z'),
    })

    expect(code).toBe(0)
    expect(out.log).toHaveBeenCalledOnce()
    const report = out.log.mock.calls[0]![0] as string
    expect(report).toContain('Heavy work stats (last 3d)')
    expect(report).toContain(
      'web:build: p90 peak 7373 MB (7.2 GB), p90 duration 2m15s, machine 8.0 GB (1 samples)'
    )
    expect(report).toContain(
      'api:test: p90 peak 1536 MB (1.5 GB), p90 duration 45.0s, machine 8.0 GB (1 samples)'
    )
    expect(report).toContain(
      'cannot-fit: web:build needs 7.2 GB; this machine has 8.0 GB'
    )
    expect(report).not.toContain('2026-11-10:')
    expect(report).toContain(
      '2026-11-13: wait=36m, exit75=2, psi>=20=25.0% (5/20)'
    )
    expect(report).toContain(
      '2026-11-14: wait=5m, exit75=0, psi>=20=50.0% (1/2)'
    )
    expect(report).toContain(
      'Totals (3d): wait=41m (13.67m/day), exit75=2, psi>=20=27.3% (6/22)'
    )
    expect(report).toContain(
      'observed:node:vitest: observed on 8.0 GB machine (no peak recorded)'
    )
    expect(report).toContain(
      'observed:cargo:test: p90 peak 2048 MB (2.0 GB), p90 duration 1m2s, machine 8.0 GB (1 samples)'
    )
  })

  it('supports --json output reading from default daemon costs path', async () => {
    const dir = await createTempDir()
    vi.stubEnv('PROJECTS_DAEMON_DIR', '')
    const defaultCostsFile = join(daemonPaths(dir, process.env).dir, 'costs.json')
    const nowMs = Date.parse('2026-11-15T01:00:00.000Z')
    const costs = new Costs(defaultCostsFile, () => nowMs)
    await costs.record('cli:check', 3072, 4096, 120_000)

    const out = { log: vi.fn() }
    const env = {
      homeDir: dir,
      pathDirs: [],
      platform: 'linux' as const,
      pathSeparator: ':',
    }

    const code = await commandHeavyStats(env, out, ['--since=7d', '--json'], {
      reserveMb: 1536,
      now: () => nowMs,
    })

    expect(code).toBe(0)
    const parsed = JSON.parse(out.log.mock.calls[0]![0] as string)
    expect(parsed.stats.sinceDays).toBe(7)
    expect(parsed.stats.keys[0].key).toBe('cli:check')
    expect(parsed.cannotFit).toHaveLength(1)
    expect(parsed.cannotFit[0].key).toBe('cli:check')
  })

  it('formats empty daily samples cleanly when keys exist without daily entries', () => {
    const text = formatHeavyStats(
      {
        sinceDays: 7,
        keys: [],
        candidateSignatures: [],
        daily: [],
        totals: {
          waitMs: 0,
          waitMinutes: 0,
          exit75Count: 0,
          psiHighSamples: 0,
          psiTotalSamples: 0,
          psiHighShare: 0,
        },
      },
      []
    )

    expect(text).toContain('(no daily samples in last 7d)')
  })
})
