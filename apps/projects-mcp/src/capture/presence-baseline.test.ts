import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  appendPresenceBaseline,
  presenceBaselinePath,
  type PresenceBaselineRecord,
} from './presence-baseline'

const record: PresenceBaselineRecord = {
  version: 1,
  at: 100,
  harnessSessionId: 'hses_1',
  executionId: 'agex_1',
  harnessKey: 'cline',
  event: 'presence.claim',
  durationMs: 12,
  success: true,
}

describe('presence baseline spool', () => {
  it('honors an explicit spool path override', () => {
    expect(
      presenceBaselinePath({
        PROJECTS_PRESENCE_BASELINE_PATH: '/tmp/custom.jsonl',
      })
    ).toBe('/tmp/custom.jsonl')
  })

  it('defaults under the user runtime directory', () => {
    const path = presenceBaselinePath({})
    expect(path.endsWith(join('.876', 'runtime', 'presence-baseline.jsonl')))
  })

  it('appends one JSON record per line', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'baseline-'))
    const path = join(dir, 'spool.jsonl')
    const env = { PROJECTS_PRESENCE_BASELINE_PATH: path }

    await appendPresenceBaseline(env, record)
    await appendPresenceBaseline(env, { ...record, event: 'presence.renew' })

    const lines = (await readFile(path, 'utf8')).trim().split('\n')
    expect(lines).toHaveLength(2)
    expect(JSON.parse(lines[0])).toEqual(record)
    expect(JSON.parse(lines[1]).event).toBe('presence.renew')
  })

  it('keeps call order across concurrent fire-and-forget appends', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'baseline-order-'))
    const path = join(dir, 'spool.jsonl')
    const env = { PROJECTS_PRESENCE_BASELINE_PATH: path }
    const events = Array.from(
      { length: 20 },
      (_, index) => `presence.${index % 2 === 0 ? 'claim' : 'renew'}`
    ) as PresenceBaselineRecord['event'][]

    await Promise.all(
      events.map((event, index) =>
        appendPresenceBaseline(env, { ...record, event, at: index })
      )
    )

    const lines = (await readFile(path, 'utf8')).trim().split('\n')
    expect(lines.map((line) => JSON.parse(line).at)).toEqual(
      events.map((_, index) => index)
    )
  })

  it('never throws when the spool is unwritable', async () => {
    const write = vi.fn(async () => {
      throw new Error('disk unavailable')
    })

    await expect(
      appendPresenceBaseline({}, record, write)
    ).resolves.toBeUndefined()
  })
})
