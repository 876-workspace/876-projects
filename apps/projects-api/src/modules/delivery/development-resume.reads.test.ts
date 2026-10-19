import { beforeEach, expect, it, vi } from 'vitest'
import type { RunRow } from './delivery.serializers.js'

const mocks = vi.hoisted(() => ({
  plan: vi.fn(),
  tasks: vi.fn(),
  comments: vi.fn(),
  attachments: vi.fn(),
  report: vi.fn(),
  checks: vi.fn(),
  dependencies: vi.fn(),
  discussions: vi.fn(),
  native: vi.fn(),
  criteria: vi.fn(),
  issueDependencies: vi.fn(),
}))
vi.mock('./delivery.plan-doc-service.js', () => ({ getPlan: mocks.plan }))
vi.mock('../run-tasks/index.js', () => ({
  listRunTasks: mocks.tasks,
  listNativeChecklists: mocks.native,
}))
vi.mock('../comments/index.js', () => ({ list: mocks.comments }))
vi.mock('../record-attachments/index.js', () => ({ list: mocks.attachments }))
vi.mock('../discussions/index.js', () => ({
  listIssueDiscussions: mocks.discussions,
}))
vi.mock('./delivery.report-repository.js', () => ({
  latestResumeReport: mocks.report,
}))
vi.mock('./delivery.repository.js', () => ({
  listChecksByRun: mocks.checks,
  listDependenciesByRun: mocks.dependencies,
  listCriteriaByIssue: mocks.criteria,
}))
vi.mock('../issues/index.js', () => ({
  listDependencies: mocks.issueDependencies,
}))
const { loadResumeContext } = await import('./development-resume.reads.js')
const ok = (data: unknown) => ({ data, error: null })
const run: RunRow = {
  id: 'run_1',
  tenantId: 'tenant_1',
  issueId: 'iss_1',
  projectId: 'prj_1',
  number: 1,
  title: 'Resume',
  status: 'implementing',
  strategy: 'direct',
  baseBranch: 'main',
  workingBranch: 'work',
  targets: [],
  startedAt: 1,
  completedAt: null,
  createdByUserId: null,
  sourceRef: null,
  planId: null,
  planRevisionId: null,
  harnessSessionId: 'hses_1',
  executionPattern: 'direct',
  baseRevision: null,
  result: null,
  completionSummary: null,
  createdAt: 1,
  updatedAt: 1,
}
const issue = {
  id: 'iss_1',
  identifier: 'TRI-2',
  title: 'Resume',
  description: 'Specification',
  status: 'started',
  priority: 'high',
  blocked: false,
}
const load = () => loadResumeContext('org', 'tenant_1', run, issue, 'hses_1')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.plan.mockResolvedValue(
    ok({
      id: 'plan_1',
      revisionId: 'revision_1',
      title: 'Plan',
      bodyMarkdown: 'Current approach',
      updatedAt: 1,
      contentFormat: 'markdown',
    })
  )
  mocks.tasks.mockResolvedValue(ok([]))
  mocks.native.mockResolvedValue(ok([]))
  mocks.comments.mockResolvedValue(
    ok({ items: [], totalCount: 0, hasMore: false })
  )
  mocks.attachments.mockResolvedValue(
    ok({
      attachments: [],
      commentAttachments: [],
      truncated: false,
      nextCursor: null,
      unavailableCount: 0,
    })
  )
  mocks.report.mockResolvedValue(null)
  mocks.checks.mockResolvedValue([])
  mocks.dependencies.mockResolvedValue([])
  mocks.discussions.mockResolvedValue(ok([]))
  mocks.criteria.mockResolvedValue([])
  mocks.issueDependencies.mockResolvedValue(
    ok({ predecessors: [], successors: [] })
  )
})

it('returns explicit complete empty linked context without project-wide discovery', async () => {
  const { sections } = await load()
  expect(sections.discussions).toMatchObject({
    authoritative: true,
    count: 0,
    returned: 0,
    data: [],
    truncated: false,
  })
  expect(sections.plan.data?.bodyMarkdown).toBe('Current approach')
  expect(sections.tasks.data?.nativeSync).toMatchObject({
    status: 'unsupported',
    blocking: false,
  })
})

it('keeps unavailable attachments partial and nonblocking while preserving Plan and Tasks', async () => {
  mocks.attachments.mockResolvedValue({
    data: null,
    error: {
      code: 'projects/record-attachment-unavailable',
      message: 'Attachments unavailable',
    },
  })
  const { sections, warnings } = await load()
  expect(sections.attachments).toMatchObject({
    authoritative: false,
    included: false,
    count: null,
  })
  expect(sections.plan.data?.id).toBe('plan_1')
  expect(warnings).toContainEqual(
    expect.objectContaining({
      code: 'projects/record-attachment-unavailable',
      blocking: false,
      retryable: false,
    })
  )
  expect(mocks.attachments).toHaveBeenCalledTimes(1)
})

it('bounds huge comments and Plan content with explicit continuation metadata', async () => {
  mocks.comments.mockResolvedValue(
    ok({
      items: [
        { id: 'c1', body: 'x'.repeat(12000), updatedAt: 1 },
        { id: 'c2', body: 'x'.repeat(12000), updatedAt: 1 },
      ],
      totalCount: 50,
      hasMore: true,
    })
  )
  mocks.plan.mockResolvedValue(
    ok({
      id: 'plan_1',
      revisionId: 'revision_1',
      title: 'Plan',
      bodyMarkdown: 'é'.repeat(100000),
      updatedAt: 1,
      contentFormat: 'markdown',
    })
  )
  const { sections } = await load()
  expect(sections.comments).toMatchObject({
    truncated: true,
    count: 50,
    returned: 1,
  })
  expect(JSON.parse(sections.comments.continuationCursor!)).toMatchObject({
    ref: 'iss_1',
    startingAfter: 'c1',
    order: 'newest',
  })
  expect(sections.plan.truncated).toBe(true)
  expect(
    Buffer.byteLength(sections.plan.data!.bodyMarkdown!)
  ).toBeLessThanOrEqual(48000)
  expect(JSON.parse(sections.plan.continuationCursor!)).toEqual({
    tool: 'issue_plan_get',
    runId: run.id,
    includeBody: true,
  })
})

it('marks an attachment manifest partial when individual records are unavailable', async () => {
  mocks.attachments.mockResolvedValue(
    ok({
      attachments: [],
      commentAttachments: [],
      truncated: false,
      nextCursor: null,
      unavailableCount: 1,
    })
  )
  const { sections, warnings } = await load()
  expect(sections.attachments).toMatchObject({
    included: true,
    authoritative: false,
  })
  expect(warnings).toContainEqual({
    code: 'projects/record-attachment-unavailable',
    message: '1 attachment records are unavailable.',
    blocking: false,
    retryable: false,
  })
})

it('returns linked Discussion summaries and preserves native Task degradation without retrying', async () => {
  mocks.discussions.mockResolvedValue(
    ok([{ id: 'd1', title: 'Unresolved choice', summary: 'Decision context' }])
  )
  mocks.native.mockResolvedValue(
    ok([{ sessionId: 'hses_1', syncStatus: 'degraded' }])
  )
  const { sections } = await load()
  expect(sections.discussions.data).toEqual([
    { id: 'd1', title: 'Unresolved choice', summary: 'Decision context' },
  ])
  expect(sections.tasks.data?.nativeSync).toMatchObject({
    status: 'degraded',
    blocking: false,
  })
  expect(mocks.native).toHaveBeenCalledTimes(1)
})

it('does not report another native runtime’s successful mirror as healthy', async () => {
  mocks.native.mockResolvedValue(
    ok([{ sessionId: 'hses_old', syncStatus: 'synced' }])
  )
  expect((await load()).sections.tasks.data?.nativeSync.status).toBe(
    'unsupported'
  )
})
