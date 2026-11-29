import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  stored: new Map<string, { review: any; findings: any[] }>(),
  updateIssue: vi.fn(async () => ({ data: { id: 'iss_1' }, error: null })),
}))

vi.mock('../delivery/index.js', () => ({
  resolveEnabledTenant: async () => ({ data: { id: 't1' }, error: null }),
  retrieveQualityExecution: vi.fn(async (_tenantId: string, id: string) => {
    const rows = [
      { id: 'exe_1', projectId: 'p1', briefId: 'brf_1' },
      { id: 'exe_other', projectId: 'p2', briefId: null },
    ]
    return rows.find((row) => row.id === id) ?? null
  }),
}))
vi.mock('../issues/index.js', () => ({
  retrieve: async (_org: string, id: string) =>
    id === 'iss_1'
      ? { data: { id: 'iss_1', projectId: 'p1' }, error: null }
      : { data: null, error: { code: 'projects/issue-not-found' } },
  update: state.updateIssue,
}))
vi.mock('./reviews.repository.js', () => ({
  retrieveReviewBySourceRef: async (_t: string, ref: string) =>
    state.stored.get(ref) ?? null,
  createReviewWithFindings: vi.fn(async (review: any, findings: any[]) => {
    const row = { review, findings }
    state.stored.set(review.sourceRef, row)
    return row
  }),
}))
vi.mock('./reviews.service.js', () => ({
  serializeExecutionReview: (r: any) => r,
  serializeReviewFinding: (f: any) => f,
}))
vi.mock('../../http/errors.js', () => ({
  getError: (code: string, overrides?: object) => ({ code, ...overrides }),
}))

import * as repository from './reviews.repository.js'
import { retrieveQualityExecution } from '../delivery/index.js'
import { recordEscapedDefect } from './reviews.escaped.js'

const input = { issueId: 'iss_1', title: 'Wrong total', description: 'Bad.' }

describe('recordEscapedDefect', () => {
  beforeEach(() => {
    state.stored.clear()
    vi.mocked(repository.createReviewWithFindings).mockClear()
    state.updateIssue.mockClear()
  })

  it('records one escaped finding and is idempotent', async () => {
    const first = await recordEscapedDefect(
      'org',
      {},
      { ...input, executionId: 'exe_1' }
    )
    expect(first.error).toBeNull()
    expect(first.data?.review).toMatchObject({
      verdict: 'changes_requested',
      provenance: 'manual',
      sourceRef: 'escaped:iss_1:exe_1',
      summaryMarkdown: 'Defect found after acceptance.',
    })
    expect(
      vi.mocked(repository.createReviewWithFindings).mock.calls[0][0]
    ).toMatchObject({ escaped: true })
    expect(first.data?.findings).toHaveLength(1)
    expect(first.data?.findings[0]).toMatchObject({
      escaped: true,
      linkedIssueId: 'iss_1',
      attribution: 'probable',
      cause: 'implementation',
      category: 'incorrect-implementation',
      severity: 'major',
    })
    await recordEscapedDefect('org', {}, { ...input, executionId: 'exe_1' })
    expect(repository.createReviewWithFindings).toHaveBeenCalledTimes(1)
  })

  it('rejects a missing Execution with the exact reason and writes nothing', async () => {
    const res = await recordEscapedDefect('org', {}, input)
    expect(res.error).toMatchObject({
      code: 'projects/invalid-request',
      reason:
        'Name the Execution that introduced the defect; if you do not know it, say so in the Issue instead.',
    })
    expect(repository.createReviewWithFindings).not.toHaveBeenCalled()
  })

  it('looks the Execution up by id instead of listing the tenant', async () => {
    await recordEscapedDefect('org', {}, { ...input, executionId: 'exe_1' })
    expect(retrieveQualityExecution).toHaveBeenCalledWith('t1', 'exe_1')
  })

  it('refuses a title or description that holds a secret and writes nothing', async () => {
    const secret = `ghp_${'a'.repeat(36)}`
    const inTitle = await recordEscapedDefect(
      'org',
      {},
      { ...input, title: secret, executionId: 'exe_1' }
    )
    expect(inTitle.error).toMatchObject({
      code: 'projects/invalid-request',
      reason: 'title contains sensitive data',
    })
    const inDescription = await recordEscapedDefect(
      'org',
      {},
      { ...input, description: `token=${secret}`, executionId: 'exe_1' }
    )
    expect(inDescription.error).toMatchObject({
      reason: 'description contains sensitive data',
    })
    expect(repository.createReviewWithFindings).not.toHaveBeenCalled()
  })

  it('rejects an Execution from another project', async () => {
    const res = await recordEscapedDefect(
      'org',
      {},
      { ...input, executionId: 'exe_other' }
    )
    expect(res.error).toMatchObject({ code: 'projects/invalid-request' })
    expect(repository.createReviewWithFindings).not.toHaveBeenCalled()
  })

  it('rejects an unknown Issue', async () => {
    const res = await recordEscapedDefect(
      'org',
      {},
      { ...input, issueId: 'iss_x', executionId: 'exe_1' }
    )
    expect(res.error).toMatchObject({ code: 'projects/issue-not-found' })
  })

  it('forwards introducedInReleaseId to update the linked Issue', async () => {
    const res = await recordEscapedDefect(
      'org',
      { userId: 'usr_1' },
      { ...input, executionId: 'exe_1', introducedInReleaseId: 'rel_1' }
    )
    expect(res.error).toBeNull()
    expect(state.updateIssue).toHaveBeenCalledWith(
      'org',
      'iss_1',
      { introducedInReleaseId: 'rel_1' },
      { actor: { type: 'user', id: 'usr_1' } }
    )
  })

  it('imports no delegation module or AI client', () => {
    const source = readFileSync(
      new URL('./reviews.escaped.ts', import.meta.url),
      'utf8'
    )
    const imports = source.match(/from '[^']+'/g) ?? []
    expect(
      imports.filter((i) => /delegat|ai-client|anthropic|openai/i.test(i))
    ).toEqual([])
  })
})
