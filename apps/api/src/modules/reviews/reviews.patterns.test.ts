import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  executions: [] as unknown[],
  findings: [] as unknown[],
  guidance: false,
}))

vi.mock('../delivery/index.js', () => ({
  listQualityExecutions: vi.fn(async () => state.executions),
  resolveEnabledTenant: async () => ({ data: { id: 't1' }, error: null }),
}))
vi.mock('../ai-catalog/index.js', () => ({
  resolveCatalogModel: async () => ({ modelFamily: 'gemini' }),
}))
vi.mock('./reviews.repository.js', () => ({
  listFindings: async () => state.findings,
  listReviewsWithFindingsForTenant: async () => [],
  listRemediationsForTenant: async () => [],
}))
const { setProvidersForTest } = await import('../../providers/index.js')

const { computeFindingPatterns, findingPatterns, SUGGESTION } =
  await import('./reviews.patterns.js')
const { listQualityExecutions } = await import('../delivery/index.js')

function finding(n: number, over: Record<string, unknown> = {}) {
  return {
    id: `f${n}`,
    executionId: 'e1',
    briefId: `b${n % 2}`,
    category: 'missing-test',
    status: 'open',
    cause: 'implementation',
    attribution: 'confirmed',
    createdAt: BigInt(100 + n),
    ...over,
  }
}

beforeEach(() => {
  state.guidance = false
  setProvidersForTest({
    runtimeFeatures: {
      getCapabilities: async () => ({ modelGuidance: state.guidance }),
    },
  } as never)
  state.executions = [{ id: 'e1', modelFamily: 'gemini' }]
  state.findings = [finding(1), finding(2), finding(3)]
})

describe('computeFindingPatterns', () => {
  it('forms a pattern from three findings across two Briefs', async () => {
    const r = await computeFindingPatterns('t1', { suggest: false })
    expect(r.patterns).toHaveLength(1)
    expect(r.patterns[0]).toMatchObject({
      category: 'missing-test',
      modelFamily: 'gemini',
      count: 3,
      briefs: 2,
      findingIds: ['f1', 'f2', 'f3'],
    })
  })

  it('needs enough findings and distinct Briefs', async () => {
    state.findings = [finding(1), finding(2)]
    expect(
      (await computeFindingPatterns('t1', { suggest: false })).patterns
    ).toEqual([])
    state.findings = [1, 2, 3].map((n) => finding(n, { briefId: 'b1' }))
    expect(
      (await computeFindingPatterns('t1', { suggest: false })).patterns
    ).toEqual([])
  })

  it('ignores environment, unknown attribution and dismissed findings', async () => {
    state.findings = [
      finding(1),
      finding(2, { cause: 'environment' }),
      finding(3, { attribution: 'unknown' }),
      finding(4, { status: 'dismissed' }),
    ]
    expect(
      (await computeFindingPatterns('t1', { suggest: false })).patterns
    ).toEqual([])
  })
})

describe('findingPatterns input', () => {
  it('reads only the Executions named by findings', async () => {
    await computeFindingPatterns('t1', { suggest: false })
    expect(listQualityExecutions).toHaveBeenLastCalledWith('t1', {
      executionIds: ['e1'],
    })
  })

  it('rejects an unreadable since with invalid-request instead of ignoring it', async () => {
    const result = await findingPatterns('o1', { since: 'last tuesday-ish' })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(result.error?.description).toBe('since is not a valid date.')
  })

  it('accepts a readable since', async () => {
    const result = await findingPatterns('o1', { since: '2026-01-01' })
    expect(result.error).toBeNull()
  })
})

describe('findingPatterns suggestion', () => {
  it('equals the text in guidance/reviews.md', () => {
    const guidance = readFileSync(
      new URL(
        '../../../../../plans/preferences-and-planning-records/guidance/reviews.md',
        import.meta.url
      ),
      'utf8'
    )
    expect(guidance).toContain(`\n${SUGGESTION}\n`)
  })

  it('is null when model guidance is off and exact when on', async () => {
    const off = await findingPatterns('o1', {})
    expect(off.data?.patterns[0]).toMatchObject({ count: 3, suggestion: null })
    state.guidance = true
    const on = await findingPatterns('o1', {})
    expect(on.data?.patterns[0].suggestion).toBe(
      'This kind of finding (missing-test) was confirmed 3 times on gemini in 2 Briefs. Consider adding a rule to its model guidance. Supporting findings: f1, f2, f3.'
    )
  })
})

describe('module imports', () => {
  it('never imports the guidance module', () => {
    const source = readFileSync(
      new URL('./reviews.patterns.ts', import.meta.url),
      'utf8'
    )
    expect(source).not.toMatch(/from '\.\.\/guidance/)
  })
})
