import { beforeEach, describe, expect, it, vi } from 'vitest'

const { execute } = vi.hoisted(() => ({ execute: vi.fn() }))
vi.mock('../../db/index.js', () => ({ prisma: { $executeRaw: execute } }))

import {
  runRuntimePayloadRetention,
  runtimeEventPayload,
} from './runtime.event-retention.js'

beforeEach(() => {
  execute.mockClear()
  execute.mockResolvedValue(12)
})

describe('runtime event payload retention', () => {
  it.each([undefined, '', '6', '-1', '30.5', '3651', 'not-a-policy'])(
    'does not move any payloads without a valid opt-in (%s)',
    async (raw) => {
      expect(
        await runRuntimePayloadRetention(
          { PROJECTS_RUNTIME_EVENT_HOT_DAYS: raw },
          30_000_000
        )
      ).toEqual({ state: raw ? 'invalid-policy' : 'disabled', archived: 0 })
      expect(execute).not.toHaveBeenCalled()
    }
  )

  it('runs a single bounded scored pass using server time and moves only copied rows', async () => {
    expect(
      await runRuntimePayloadRetention(
        { PROJECTS_RUNTIME_EVENT_HOT_DAYS: '30' },
        30_000_000
      )
    ).toEqual({ state: 'ran', archived: 12, cutoff: 27_408_000 })
    expect(execute).toHaveBeenCalledOnce()
    const [template, ...args] = execute.mock.calls[0]!
    expect(args).toEqual([27408000n, 27408000n, 250, 30000000n, 30000000n])
    const sql = template.join('?')
    expect(sql).toContain('FOR UPDATE OF event SKIP LOCKED')
    expect(sql).toContain('binding.tenant_id = event.tenant_id')
    expect(sql).toContain('FROM copied')
    expect(sql).not.toMatch(/DELETE\s+FROM/i)
  })

  it('hydrates historical payloads but prefers hot fields when they still exist', () => {
    const archive = {
      safeAttributesJson: { text: 'redacted' },
      omittedAttributes: ['secret'],
    }
    expect(
      runtimeEventPayload({
        safeAttributesJson: null,
        omittedAttributes: null,
        archivedPayload: archive,
      })
    ).toEqual(archive)
    expect(
      runtimeEventPayload({
        safeAttributesJson: { active: true },
        omittedAttributes: null,
        archivedPayload: archive,
      })
    ).toEqual({
      safeAttributesJson: { active: true },
      omittedAttributes: ['secret'],
    })
    expect(
      runtimeEventPayload({ safeAttributesJson: null, omittedAttributes: null })
    ).toEqual({ safeAttributesJson: null, omittedAttributes: null })
  })
})
