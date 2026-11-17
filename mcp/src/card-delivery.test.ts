import { describe, expect, it, vi } from 'vitest'
import { withCardDelivery, triggerFor } from './card-delivery.js'
import { DEFAULT_FEATURES } from './feature-policy.js'

function harness(card: unknown, features = DEFAULT_FEATURES) {
  const claimed = new Set<string>()
  const deliver = vi.fn(async (_org: string, input: { sessionId: string }) => {
    // Mirrors the server: one winner per session and card.
    const key = `${input.sessionId}:x`
    if (claimed.has(key)) return { data: { card: null }, error: null }
    claimed.add(key)
    return { data: { card }, error: null }
  })
  const handlers: Record<string, (...a: unknown[]) => Promise<unknown>> = {}
  const server = {
    registerTool: (name: string, _d: unknown, h: never) => {
      handlers[name] = h
    },
  }
  const wrapped = withCardDelivery(
    server as never,
    { guidance: { deliver } } as never,
    { organizationId: 'org' } as never,
    () => features
  )
  const ok = async () => ({
    content: [{ type: 'text', text: 'done' }],
    structuredContent: { issue: { id: 'iss_1' }, sessionId: 's1' },
  })
  for (const name of [
    'issue.create',
    'issue_comment.create',
    'session.start',
    'session.end',
    'delegate.start',
    'issue.get',
  ])
    wrapped.registerTool(name, {} as never, ok as never)
  return { handlers, deliver }
}
const card = {
  slug: 'projects/cards/finish',
  revisionId: 'r',
  digest: 'd',
  summary: 'Submit a report.',
  rules: [],
}

describe('card delivery triggers', () => {
  it.each([
    ['issue.create', {}, 'issue-created'],
    ['issue_comment.create', {}, 'issue-commented'],
    ['session.start', { role: 'orchestrator' }, 'session-started-orchestrator'],
    ['session.end', {}, 'session-ended'],
    ['delegate.start', {}, 'delegation-started'],
  ])('%s maps to %s', (name, args, trigger) => {
    expect(triggerFor(name, args, {})?.trigger).toBe(trigger)
  })
  it('ignores non-orchestrator session.start and counts only ungrouped issues', () => {
    expect(triggerFor('session.start', { role: 'worker' }, {})).toBeNull()
    expect(
      triggerFor(
        'issue.create',
        { parentIssue: 'PROJ-1' },
        { structuredContent: { issue: { id: 'iss_1' } } }
      )
    ).toEqual({ trigger: 'issue-created' })
  })
  it('attaches a claimed card once and leaves other tools alone', async () => {
    const { handlers, deliver } = harness(card)
    const first = (await handlers['session.end']!({})) as {
      content: { text: string }[]
      structuredContent: { guidance: unknown }
    }
    expect(first.structuredContent.guidance).toEqual(card)
    expect(first.content.at(-1)!.text).toBe('Guidance: Submit a report.')
    const second = (await handlers['session.end']!({})) as {
      structuredContent: { guidance?: unknown }
    }
    expect(second.structuredContent.guidance).toBeUndefined()
    await handlers['issue.get']!({})
    expect(deliver).toHaveBeenCalledTimes(2)
  })
  it('passes enabled features to the server for filtering', async () => {
    const features = { ...DEFAULT_FEATURES, cycles: false }
    const { handlers, deliver } = harness(card, features)
    await handlers['issue_comment.create']!({})
    expect(deliver.mock.calls[0]![1]).toMatchObject({ features })
  })
})
