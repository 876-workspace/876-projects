import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DocsApplyPatchInput } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({ patch: vi.fn(), find: vi.fn(), sections: vi.fn(), transaction: {} }))
vi.mock('../docs.apply.js', () => ({ applyPatch: mocks.patch }))
vi.mock('../docs.apply.repository.js', () => ({
  findPageByKey: mocks.find,
  withReportDraft: async (_tenant: string, _project: string, work: (tx: object) => Promise<unknown>) => work(mocks.transaction),
}))
vi.mock('../docs.revisions.repository.js', () => ({ getPageSections: mocks.sections }))
const { writeReportDraft } = await import('../docs.report-draft.js')

beforeEach(() => vi.clearAllMocks())

describe('report Docs draft', () => {
  it('creates then updates the same page through the authored draft path, carrying sources and report link', async () => {
    let page: { id: string; structureVersion: number } | null = null
    const submissions: DocsApplyPatchInput[] = []
    mocks.find.mockImplementation(async () => page)
    mocks.sections.mockResolvedValue([{ key: 'findings', version: 2 }, { key: 'sources', version: 3 }])
    mocks.patch.mockImplementation(async (_org, _project, input: DocsApplyPatchInput) => {
      submissions.push(input)
      if (input.createPage) page = { id: 'page', structureVersion: 1 }
      return { data: { pageId: page?.id, state: 'draft' }, error: null }
    })
    const input = {
      tenantId: 'tenant', projectId: 'project', runId: 'run', executionId: 'execution', reportId: 'agexrpt_123',
      title: 'Research findings', summary: 'Findings about a contract', bodyMarkdown: 'The contract supports pull context.',
      artifactMetadata: { sources: [{ url: 'https://example.com/docs', title: 'Docs', claim: 'Pull context is supported.', verified: false }] },
    }
    expect((await writeReportDraft('org', input)).error).toBeNull()
    expect((await writeReportDraft('org', { ...input, bodyMarkdown: 'Updated findings' })).error).toBeNull()
    expect(submissions[0]).toMatchObject({ createPage: { key: 'report-agexrpt-123', visibility: 'internal' }, runId: 'run', draftedBy: { kind: 'execution', id: 'execution' } })
    expect(submissions[1]).toMatchObject({ pageRef: 'page', expectedStructureVersion: 1, sections: [{ key: 'findings', expectedVersion: 2 }, { key: 'sources', expectedVersion: 3 }] })
    expect(submissions[1].createPage).toBeUndefined()
    expect(submissions[0].sections[0].bodyMarkdown).toContain('/reports/runs/agexrpt_123')
    expect(submissions[0].sections[1].bodyMarkdown).toContain('[Docs](https://example.com/docs): Pull context is supported. (unverified)')
    expect(mocks.patch.mock.calls[0][3]).toEqual({ tenant: { id: 'tenant' }, project: { id: 'project' }, transaction: mocks.transaction })
  })
})
