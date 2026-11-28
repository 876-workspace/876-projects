import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  UsageLedger,
  bucketStatus,
  normalizeLedgerRow,
  type LedgerRow,
} from './usage-ledger.js'
import { runUsageStep, type UsageStepDeps } from './usage-preflight.js'
import { ProbeBudget, localProbeLock } from './usage-probe.js'
import { readAgyUsage } from './usage-readers.js'
import type { LaunchProfileEntry } from './profiles.js'

const at = (iso: string) => Math.floor(Date.parse(iso) / 1000)
const NOW = at('2026-11-24T12:00:00Z')
const CLAUDE_RESET = '2026-11-28T10:59:00Z'
const GEMINI_RESET = '2026-11-30T20:25:00Z'

/** What `agy -p "/usage"` prints: two groups, each with its own weekly window. */
const twoBucketReading = (geminiRemaining: number) =>
  JSON.stringify({
    command: {
      data: {
        groups: [
          {
            name: 'Claude and GPT models',
            buckets: [
              { window: 'weekly', remaining_fraction: 0, reset_time: CLAUDE_RESET },
            ],
          },
          {
            name: 'Gemini models',
            buckets: [
              {
                window: 'weekly',
                remaining_fraction: geminiRemaining,
                reset_time: GEMINI_RESET,
              },
            ],
          },
        ],
      },
    },
  })

const gemini = (model = 'gemini-4-neon-xhigh') => ({
  name: 'agy1-neon',
  profile: { harness: 'agy', account: 'agy1', model } as LaunchProfileEntry,
})
const claude = () => ({
  name: 'agy1-claude',
  profile: {
    harness: 'agy',
    account: 'agy1',
    model: 'claude-sonnet-5-5-low',
  } as LaunchProfileEntry,
})

/** The guess a failed launch left: the window named from a reset time, not reported. */
const staleEstimate = (): LedgerRow =>
  normalizeLedgerRow({
    harnessKey: 'agy',
    accountRef: 'agy1',
    bucket: 'gemini',
    windowKind: 'weekly',
    windowMinutes: null,
    scopeModel: null,
    state: 'exhausted',
    provenance: 'error',
    usedPercent: null,
    resetsAt: at('2026-11-28T11:01:00Z'),
    observedAt: NOW - 3600,
  })

describe('agy readings with a Claude/GPT bucket and a Gemini bucket', () => {
  let home: string
  let deps: UsageStepDeps
  let output: string
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), '876-agy-buckets-'))
    output = twoBucketReading(0.94)
    deps = {
      host: { homeDir: home, platform: 'linux', pathDirs: [], pathSeparator: ':' },
      now: NOW,
      ledger: new UsageLedger({ homeDir: home }),
      budget: new ProbeBudget(join(home, 'budget.json')),
      lock: localProbeLock(home),
      run: vi.fn(),
      reader: vi.fn(async (subject) =>
        readAgyUsage(output, { accountRef: subject.accountRef, observedAt: NOW })
      ),
      probe: vi.fn(async () => ({ kind: 'budget-spent' as const })),
    }
  })
  afterEach(() => rm(home, { recursive: true, force: true }))

  it('keeps the two buckets apart: the spent Claude/GPT bucket never marks Gemini', () => {
    const rows = readAgyUsage(output, { accountRef: 'agy1', observedAt: NOW })
    expect(rows.map((row) => [row.bucket, row.state, row.resetsAt])).toEqual([
      ['claude', 'exhausted', at(CLAUDE_RESET)],
      ['gemini', 'available', at(GEMINI_RESET)],
    ])
  })

  it('lets a fresh reading of the Gemini bucket win over a stale estimate', async () => {
    await deps.ledger.record([staleEstimate()])
    // Before the fix this refused with "agy (gemini, weekly~) exhausted".
    expect(await runUsageStep({ candidates: [gemini()] }, deps)).toMatchObject({
      ok: true,
    })
    expect(deps.reader).toHaveBeenCalledTimes(1)
    const rows = await deps.ledger.read()
    expect(
      bucketStatus(rows, { harnessKey: 'agy', accountRef: 'agy1', bucket: 'gemini' }, NOW)
    ).toMatchObject({ state: 'available', provenance: 'reported' })
  })

  it('lets the fresh reading win over a quota suspension made from the same estimate', async () => {
    deps.suspendedRoutes = [
      {
        scopeKey: 'agy:agy1:gemini',
        harnessKey: 'agy',
        accountRef: 'agy1',
        bucket: 'gemini',
        model: null,
        reason: 'quota',
        status: 'suspended',
        resetAt: at('2026-11-28T11:01:00Z'),
        observedAt: NOW - 3600,
      },
    ] as unknown as UsageStepDeps['suspendedRoutes']
    expect(await runUsageStep({ candidates: [gemini()] }, deps)).toMatchObject({
      ok: true,
    })
  })

  it('still refuses the Claude/GPT bucket, which the same reading shows spent', async () => {
    const result = await runUsageStep({ candidates: [claude()] }, deps)
    expect(result).toMatchObject({ ok: false })
    if (result.ok) throw new Error('expected refusal')
    expect(result.message).toContain('claude, weekly')
  })

  it('still refuses a Gemini bucket that is genuinely exhausted, with the reading\'s reset', async () => {
    output = twoBucketReading(0)
    await deps.ledger.record([staleEstimate()])
    const result = await runUsageStep({ candidates: [gemini()] }, deps)
    expect(result).toMatchObject({ ok: false })
    if (result.ok) throw new Error('expected refusal')
    expect(result.message).toContain('gemini, weekly')
    expect(result.message).not.toContain('weekly~')
    expect(result.message).toContain('2026-11-30T20:25Z')
  })

  it('launches unverified on trust when a recorded estimate cannot be checked live (PROJ-169)', async () => {
    vi.mocked(deps.reader!).mockResolvedValue(null)
    await deps.ledger.record([staleEstimate()])
    expect(await runUsageStep({ candidates: [gemini()] }, deps)).toMatchObject({
      ok: true,
      unverified: true,
    })
  })
})
