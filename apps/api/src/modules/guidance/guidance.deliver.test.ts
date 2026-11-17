import { beforeEach, describe, expect, it, vi } from 'vitest'
import { systemGuidanceSeed } from '@876/projects/guidance'

const claims = new Set<string>()
const issues = new Map<string, Set<string>>()
let reports = 0
const features = {
  liveSessions: true,
  goals: true,
  cycles: true,
  timeTracking: true,
  captures: true,
  transcriptCapture: false,
}

vi.mock('./guidance.repository.js', () => ({
  list: vi.fn(),
  published: async () =>
    systemGuidanceSeed.map((entry, i) => ({
      artifact: {
        ...entry.artifact,
        id: `a${i}`,
        status: 'published',
        managedBy: 'seed',
        stableRevisionId: `r${i}`,
        canaryRevisionId: null,
        createdAt: 0,
        updatedAt: 0,
      },
      revision: {
        ...entry.revision,
        id: `r${i}`,
        guidanceId: `a${i}`,
        revision: 1,
        checksum: `sha256:${entry.artifact.slug}`,
        source: 'seed',
        createdByUserId: null,
        createdAt: 0,
      },
    })),
  claimDelivery: async (s: string, d: string) => {
    const key = `${s}:${d}`
    if (claims.has(key)) return false
    claims.add(key)
    return true
  },
  recordSessionIssue: async (s: string, i: string) => {
    const set = issues.get(s) ?? new Set()
    set.add(i)
    issues.set(s, set)
    return set.size
  },
}))
vi.mock('../delivery/index.js', () => ({
  retrieveExecution: vi.fn(),
  getCompactRunContext: vi.fn(),
  resolveEnabledTenant: async () => ({ data: { id: 't' }, error: null }),
  listReportsByExecution: async () => ({
    data: { items: Array(reports).fill({}) },
    error: null,
  }),
}))
vi.mock('../harness-sessions/index.js', () => ({ retrieveSession: vi.fn() }))

const { deliver } = await import('./guidance.service.js')
const base = { sessionId: 's1', features, channel: 'stable' as const }

beforeEach(() => {
  claims.clear()
  issues.clear()
  reports = 0
})

describe('guidance card triggers', () => {
  it('delivers where-work-goes on the first projects_write resource issue action create, once', async () => {
    const first = (await deliver('org', {
      ...base,
      trigger: 'issue-created',
      issueId: 'i1',
    })) as { card: { slug: string } | null }
    expect(first.card?.slug).toBe('projects/cards/where-work-goes')
    const again = (await deliver('org', {
      ...base,
      trigger: 'issue-commented',
    })) as { card: unknown }
    expect(again.card).toBeNull()
  })
  it('delivers planning when several issues are created in a session', async () => {
    await deliver('org', { ...base, trigger: 'issue-created', issueId: 'i1' })
    const second = (await deliver('org', {
      ...base,
      trigger: 'issue-created',
      issueId: 'i2',
    })) as { card: { slug: string } | null }
    expect(second.card?.slug).toBe('projects/cards/planning')
  })
  it('delivers delegation for orchestrators', async () => {
    const r = (await deliver('org', {
      ...base,
      trigger: 'session-started-orchestrator',
    })) as { card: { slug: string } | null }
    expect(r.card?.slug).toBe('projects/cards/delegation')
  })
  it('delivers delegation on delegation-started', async () => {
    const r = (await deliver('org', {
      ...base,
      trigger: 'delegation-started',
    })) as { card: { slug: string } | null }
    expect(r.card?.slug).toBe('projects/cards/delegation')
  })
  it('delivers finish only without an execution report', async () => {
    reports = 1
    const withReport = (await deliver('org', {
      ...base,
      trigger: 'session-ended',
    })) as { card: unknown }
    expect(withReport.card).toBeNull()
    reports = 0
    const r = (await deliver('org', {
      ...base,
      trigger: 'session-ended',
    })) as { card: { slug: string } | null }
    expect(r.card?.slug).toBe('projects/cards/finish')
  })
  it('lets only one of two competing claims win', async () => {
    const results = await Promise.all([
      deliver('org', { ...base, trigger: 'session-ended' }),
      deliver('org', { ...base, trigger: 'session-ended' }),
    ])
    expect(results.filter((r) => (r as { card: unknown }).card).length).toBe(1)
  })
  it('filters feature-gated cards and rules by enabled features', async () => {
    const noGoals = (await deliver('org', {
      ...base,
      features: { ...features, goals: false },
      trigger: 'issue-created',
      issueId: 'i1',
    })) as { card: { rules: string[] } }
    await deliver('org', {
      ...base,
      features: { ...features, goals: false },
      trigger: 'issue-created',
      issueId: 'i2',
    })
    expect(claims.has('s1:sha256:projects/cards/planning')).toBe(false)
    expect(noGoals.card.rules.join(' ')).not.toMatch(/goal/i)
    const noCycles = (await deliver('org', {
      ...base,
      sessionId: 's2',
      features: { ...features, cycles: false },
      trigger: 'issue-commented',
    })) as { card: { rules: string[] } }
    expect(noCycles.card.rules.join(' ')).not.toMatch(/cycle/i)
  })
})
