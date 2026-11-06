import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BriefRow } from '../delivery.serializers.js'

const mocks = vi.hoisted(() => ({ query: vi.fn(), run: vi.fn(), list: vi.fn(), create: vi.fn() }))
vi.mock('../../../db/index.js', () => ({ prisma: {
  $transaction: async (work: (tx: unknown) => Promise<unknown>) => work({
    $queryRaw: mocks.query,
    run: { findFirst: mocks.run },
    brief: { findMany: mocks.list, create: mocks.create },
  }),
} }))
vi.mock('../../issues/index.js', () => ({ createIssueTransaction: vi.fn() }))
const { applyWorkflowBriefs } = await import('../delivery.repository.js')
const { serializeBrief } = await import('../delivery.serializers.js')
const { createBriefBodySchema, updateBriefBodySchema } = await import('../delivery.schemas.js')
const { workflowTemplates } = await import('../delivery.workflow-service.js')

let rows: BriefRow[]
beforeEach(() => {
  vi.clearAllMocks()
  rows = []
  mocks.run.mockResolvedValue({ id: 'run', status: 'planning' })
  mocks.list.mockImplementation(async () => rows)
  mocks.create.mockImplementation(async ({ data }) => {
    const row = { stepId: null, objective: null, issuedAt: null, closedAt: null, authorExecutionId: null, authorUserId: null, continuationReason: null, ...data }
    rows.push(row)
    return row
  })
})

describe('workflow brief persistence', () => {
  it('creates ordered drafts with lineage and reapplication is a no-op', async () => {
    const kinds = workflowTemplates['research-then-implement']
    expect(kinds).toEqual(['research', 'plan', 'implementation', 'review'])
    const first = await applyWorkflowBriefs('tenant', 'run', 'research-then-implement', kinds, 'Understand contracts')
    expect(first?.map((brief) => brief.kind)).toEqual(kinds)
    expect(first?.map((brief) => brief.position)).toEqual([0, 1, 2, 3])
    expect(first?.map((brief) => brief.predecessorBriefId)).toEqual([null, rows[0].id, rows[1].id, rows[2].id])
    expect(first?.map((brief) => brief.lineageKind)).toEqual([null, 'follow-up', 'follow-up', 'follow-up'])
    expect(first?.every((brief) => brief.status === 'draft' && brief.title.startsWith('Understand contracts'))).toBe(true)
    const second = await applyWorkflowBriefs('tenant', 'run', 'research-then-implement', kinds, 'Changed title')
    expect(second).toEqual(first)
    expect(mocks.create).toHaveBeenCalledTimes(4)
    expect(mocks.query).toHaveBeenCalledTimes(2)
    expect(mocks.list).toHaveBeenCalledWith(expect.objectContaining({ where: { tenantId: 'tenant', runId: 'run' } }))
  })

  it('rejects terminal runs inside the write lock', async () => {
    mocks.run.mockResolvedValue({ id: 'run', status: 'completed' })
    expect(await applyWorkflowBriefs('tenant', 'run', 'research-only', ['research'], 'Title')).toBeNull()
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it.each(['research-only', 'implement-review'] as const)('stages the optional %s catalog template', async (template) => {
    const result = await applyWorkflowBriefs('tenant', 'run', template, workflowTemplates[template], 'Issue')
    expect(result?.map((brief) => brief.kind)).toEqual(template === 'research-only' ? ['research'] : ['implementation', 'review'])
  })

  it('defaults existing briefs and round trips every supported kind', async () => {
    await applyWorkflowBriefs('tenant', 'run', 'research-only', ['research'], 'Title')
    const legacy = { ...rows[0], kind: undefined }
    expect(serializeBrief(legacy).kind).toBe('implementation')
    for (const kind of ['research', 'design', 'plan', 'implementation', 'review', 'verification', 'other'] as const) {
      expect(createBriefBodySchema.parse({ key: 'brief', title: 'Title', bodyMarkdown: 'Body', kind }).kind).toBe(kind)
      expect(updateBriefBodySchema.parse({ kind }).kind).toBe(kind)
      expect(serializeBrief({ ...legacy, kind }).kind).toBe(kind)
    }
    expect(createBriefBodySchema.parse({ key: 'brief', title: 'Title', bodyMarkdown: 'Body' }).kind).toBeUndefined()
  })
})
