import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ExecutionReviewRow,
  ReviewFindingRow,
} from './reviews.repository.js'

type Facts = {
  executionId: string
  briefId: string | null
  scopePaths: string[]
  forbiddenPaths: string[]
  verifications: Array<{
    id: string
    name: string
    kind: string
    status: string
    summary: string
  }>
  changedPaths: string[]
}

const reviews: ExecutionReviewRow[] = []
const findings: ReviewFindingRow[] = []
let facts: Facts

vi.mock('../delivery/index.js', () => ({
  resolveEnabledTenant: async () => ({ data: { id: 'tenant_1' }, error: null }),
  readMachineScanFacts: async () => ({ data: facts, error: null }),
}))
vi.mock('./reviews.repository.js', () => ({
  createReviewWithFindings: async (
    review: ExecutionReviewRow,
    list: ReviewFindingRow[]
  ) => {
    reviews.push(review)
    findings.push(...list)
    return { review, findings: list }
  },
  listMachineKeys: vi.fn(
    async (_t: string, executionId: string, keys: string[]) =>
      new Set(
        findings
          .filter(
            (f) =>
              f.executionId === executionId &&
              f.machineKey !== null &&
              keys.includes(f.machineKey)
          )
          .map((f) => f.machineKey as string)
      )
  ),
}))

const repository = await import('./reviews.repository.js')
const { runMachineScan } = await import('./reviews.machine.js')

function baseFacts(overrides: Partial<Facts> = {}): Facts {
  return {
    executionId: 'agex_1',
    briefId: 'brief_1',
    scopePaths: [],
    forbiddenPaths: [],
    verifications: [],
    changedPaths: [],
    ...overrides,
  }
}
const check = (id: string, kind: string, status: string) => ({
  id,
  name: `${kind} check`,
  kind,
  status,
  summary: 'output',
})

beforeEach(() => {
  reviews.length = 0
  findings.length = 0
  facts = baseFacts()
})

describe('runMachineScan', () => {
  it('turns failed tests and lint into findings', async () => {
    facts = baseFacts({
      verifications: [
        check('v1', 'tests', 'failed'),
        check('v2', 'lint', 'failed'),
      ],
    })
    const result = await runMachineScan('org_1', 'agex_1')
    expect(result.data).toMatchObject({ created: 2, skipped: 0 })
    expect(findings[0]).toMatchObject({
      title: 'tests check failed',
      category: 'incorrect-implementation',
      severity: 'major',
      cause: 'unknown',
      attribution: 'unknown',
      provenance: 'machine',
      descriptionMarkdown: 'output',
    })
    expect(findings[0].evidence).toContainEqual({
      kind: 'verification',
      id: 'v1',
    })
    expect(findings[1]).toMatchObject({
      category: 'maintainability',
      severity: 'minor',
    })
  })

  it('ignores passed and pending verifications', async () => {
    facts = baseFacts({
      verifications: [
        check('v1', 'tests', 'passed'),
        check('v2', 'build', 'pending'),
      ],
    })
    const result = await runMachineScan('org_1', 'agex_1')
    expect(result.data).toEqual({ created: 0, skipped: 0, reviewId: null })
    expect(reviews).toHaveLength(0)
  })

  it('records one scope finding for paths outside scope', async () => {
    facts = baseFacts({
      scopePaths: ['src/**'],
      changedPaths: ['src/a.ts', 'src/b.ts', 'docs/x.md'],
    })
    await runMachineScan('org_1', 'agex_1')
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      title: "Changed outside the Brief's scope",
      category: 'scope-violation',
      severity: 'major',
    })
    expect(findings[0].evidence).toContainEqual({
      kind: 'file',
      path: 'docs/x.md',
    })
    expect(findings[0].evidence).not.toContainEqual({
      kind: 'file',
      path: 'src/a.ts',
    })
  })

  it('flags forbidden paths without scopePaths and caps the listed paths', async () => {
    facts = baseFacts({
      forbiddenPaths: ['secrets/**'],
      changedPaths: ['src/a.ts', 'secrets/a', 'secrets/b'],
    })
    await runMachineScan('org_1', 'agex_1')
    expect(findings).toHaveLength(1)
    expect(findings[0].evidence).toHaveLength(2)
    reviews.length = 0
    findings.length = 0
    facts = baseFacts({
      forbiddenPaths: ['x/**'],
      changedPaths: Array.from({ length: 23 }, (_, i) => `x/${i}`),
    })
    await runMachineScan('org_1', 'agex_1')
    expect(findings[0].evidence).toHaveLength(21)
    expect(findings[0].evidence).toContainEqual({
      kind: 'note',
      text: 'and 3 more',
    })
  })

  it('creates findings once and records an inconclusive machine review', async () => {
    facts = baseFacts({ verifications: [check('v1', 'tests', 'failed')] })
    const first = await runMachineScan('org_1', 'agex_1')
    const second = await runMachineScan('org_1', 'agex_1')
    expect(first.data?.created).toBe(1)
    expect(second.data).toEqual({ created: 0, skipped: 1, reviewId: null })
    // One lookup per scan, by the machineKey column.
    expect(repository.listMachineKeys).toHaveBeenCalledTimes(2)
    expect(repository.listMachineKeys).toHaveBeenLastCalledWith(
      'tenant_1',
      'agex_1',
      ['verification:v1']
    )
    expect(findings[0].machineKey).toBe('verification:v1')
    expect(reviews).toHaveLength(1)
    expect(reviews[0]).toMatchObject({
      verdict: 'inconclusive',
      provenance: 'machine',
      reviewerUserId: null,
      reviewerExecutionId: null,
      sourceRef: 'machine:agex_1:verification:v1',
      summaryMarkdown:
        'Machine scan of recorded facts. Findings are possible defects until a reviewer confirms or dismisses them.',
    })
  })

  it('imports no delegation module or model client', () => {
    const source = readFileSync(
      new URL('./reviews.machine.ts', import.meta.url),
      'utf8'
    )
    const imports = [...source.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1])
    expect(
      imports.filter((i) => /deleg|anthropic|openai|model/i.test(i))
    ).toEqual([])
  })
})
