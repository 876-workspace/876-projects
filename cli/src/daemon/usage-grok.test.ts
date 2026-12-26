import { readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { sessionUsageReader } from './usage-sources.js'

const fixture = JSON.parse(
  readFileSync(
    join(import.meta.dirname, '__fixtures__/usage-sessions/grok/usage.json'),
    'utf8'
  )
)

let home: string
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'grok-'))
})
afterEach(() => rm(home, { recursive: true, force: true }))

async function read(usage: unknown, summary?: object) {
  const folder = join(home, '.grok/sessions/%2Frepo/s1')
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, 'usage.json'), JSON.stringify(usage))
  if (summary)
    await writeFile(join(folder, 'summary.json'), JSON.stringify(summary))
  let skipped = 0
  const result = await sessionUsageReader('grok')!.read({
    homeDir: home,
    configDir: null,
    nativeSessionId: 's1',
    state: { session: null },
    final: true,
    onSkipped: (count) => {
      skipped += count
    },
  })
  if (result.state !== 'read') throw new Error(result.state)
  return { ...result, skipped }
}

const turn = (turnNumber: number, overrides: object = {}) => ({
  ...fixture.turns[0],
  turnNumber,
  ...overrides,
})

describe('Grok session usage', () => {
  it('reads the fixture, and its total when the session has no source', async () => {
    const { records, harnessTotalTokens } = await read(fixture, {})
    expect(records).toEqual([
      expect.objectContaining({
        requestKey: 'grok:s1:1',
        grain: 'request',
        rawModel: 'grok-4.7-build',
        inputTokens: 24_817,
        cachedInputTokens: 10_112,
        cacheWrite5mTokens: 0,
        outputTokens: 74,
        reasoningTokens: 73,
        harnessEstimate: 0.0118694,
        observedAt: Date.parse('2026-12-24T17:39:59Z') / 1000,
      }),
    ])
    expect(harnessTotalTokens).toBe(24_891)
  })

  it('leaves the turns of the source session to it', async () => {
    const forkedAt = '2026-12-24T17:40:00Z'
    const { records, harnessTotalTokens } = await read(
      {
        ...fixture,
        turns: [turn(1), turn(2, { endedAt: '2026-12-24T18:00:00Z' })],
      },
      { parent_session_id: 's0', forked_at: forkedAt }
    )
    expect(records.map((row) => row.requestKey)).toEqual(['grok:s1:2'])
    expect(harnessTotalTokens).toBeNull()
  })

  it('writes one record per model only when the models add up to the turn', async () => {
    const usage = (inputTokens: number, outputTokens: number) => ({
      inputTokens,
      outputTokens,
      modelCalls: 2,
    })
    const modelUsage = { a: usage(100, 10), b: usage(50, 5) }
    const { records } = await read({
      ...fixture,
      turns: [
        turn(1, { ...usage(150, 15), modelUsage }),
        turn(2, { ...usage(400, 15), modelUsage }),
      ],
    })
    expect(
      records.map((row) => [row.requestKey, row.grain, row.inputTokens])
    ).toEqual([
      ['grok:s1:1:a', 'turn', 100],
      ['grok:s1:1:b', 'turn', 50],
      ['grok:s1:2', 'turn', 400],
    ])
  })

  it('keeps an incomplete turn without its estimate and with unknown counts', async () => {
    const { outputTokens: _, ...partial } = turn(1, { usageIsIncomplete: true })
    const { records, skipped } = await read({
      ...fixture,
      turns: [partial, turn(2, { inputTokens: -5 })],
    })
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({
      inputTokens: 24_817,
      outputTokens: null,
    })
    expect(records[0]).not.toHaveProperty('harnessEstimate')
    expect(skipped).toBe(1)
  })
})
