import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createDecision: vi.fn(),
  updateDecision: vi.fn(),
  retrieveDecision: vi.fn(),
  retrieveDecisionByNumber: vi.fn(),
  findDecisionKnowledgeSource: vi.fn(),
  retrievePlanPhase: vi.fn(),
  retrievePlanScope: vi.fn(),
  retrieveStep: vi.fn(),
  retrieveExecution: vi.fn(),
  resolveEnabledTenant: vi.fn(),
  resolveRun: vi.fn(),
  resolveScope: vi.fn(),
  resolveDecisionScope: vi.fn(),
  validateExecution: vi.fn(),
  validateScopedExecution: vi.fn(),
  assertRunMutable: vi.fn(),
  emitDeliveryEvent: vi.fn(),
  retrieveDecisionApproval: vi.fn(),
  markDecisionDocsStale: vi.fn(),
}))

vi.mock('../delivery.decision-references.js', () => ({
  markDecisionDocsStale: mocks.markDecisionDocsStale,
  syncDecisionMentions: vi.fn(),
}))

vi.mock('../delivery.repository.js', () => ({
  createDecision: mocks.createDecision,
  updateDecision: mocks.updateDecision,
  retrieveDecision: mocks.retrieveDecision,
  retrieveDecisionByNumber: mocks.retrieveDecisionByNumber,
  findDecisionKnowledgeSource: mocks.findDecisionKnowledgeSource,
  retrievePlanPhase: mocks.retrievePlanPhase,
  retrievePlanScope: mocks.retrievePlanScope,
  retrieveStep: mocks.retrieveStep,
  retrieveExecution: mocks.retrieveExecution,
}))

vi.mock('../delivery.policy-repository.js', () => ({
  retrieveDecisionApproval: mocks.retrieveDecisionApproval,
}))

vi.mock('../delivery.service.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
  resolveRun: mocks.resolveRun,
  resolveScope: mocks.resolveScope,
  resolveDecisionScope: mocks.resolveDecisionScope,
  validateExecution: mocks.validateExecution,
  validateScopedExecution: mocks.validateScopedExecution,
  assertRunMutable: mocks.assertRunMutable,
}))

vi.mock('../delivery.event-write.js', () => ({
  emitDeliveryEvent: mocks.emitDeliveryEvent,
  resolveEventActor: () => ({}),
}))

const { createDecision, updateDecision, retrieveDecisionByNumber } =
  await import('../delivery.plan-service.js')
const { createScopedDecision } = await import('../delivery.phase-service.js')

type TestDecision = Record<string, unknown> & {
  id?: string
  projectId?: string
  number?: number | null
  currentRevision?: number
  title?: string
}
type TestRevision = Record<string, unknown>
const reviewer = {
  actorUserId: 'usr_reviewer',
  verifiedPersonId: 'usr_reviewer',
}

describe('decision service (04b)', () => {
  let decisions: TestDecision[] = []
  let revisions: TestRevision[] = []

  beforeEach(() => {
    vi.resetAllMocks()
    decisions = []
    revisions = []

    mocks.resolveEnabledTenant.mockResolvedValue({
      data: { id: 'ten_1' },
      error: null,
    })
    mocks.resolveRun.mockImplementation(async (_tenantId, runId) => ({
      data: { id: runId, projectId: 'prj_1', issueId: 'iss_1' },
      error: null,
    }))
    mocks.resolveScope.mockImplementation(async (_tenantId, scope) => ({
      data: {
        planId: 'planId' in scope ? scope.planId : null,
        phaseId: 'phaseId' in scope ? scope.phaseId : null,
      },
      error: null,
    }))
    mocks.resolveDecisionScope.mockImplementation(
      async (_tenantId, params) => ({
        data: {
          planId: params.planId ?? null,
          phaseId: params.phaseId ?? null,
        },
        error: null,
      })
    )
    mocks.retrievePlanScope.mockImplementation(async (_tenantId, planId) => ({
      id: planId,
      projectId: 'prj_1',
      key: `KEY_${planId}`,
      title: `Plan ${planId}`,
    }))
    mocks.retrievePlanPhase.mockResolvedValue({
      id: 'phase_1',
      projectId: 'prj_1',
      number: 1,
      title: 'Phase 1',
    })
    mocks.validateExecution.mockResolvedValue(null)
    mocks.validateScopedExecution.mockResolvedValue(null)
    mocks.assertRunMutable.mockReturnValue(null)
    mocks.retrieveDecisionApproval.mockResolvedValue(null)
    mocks.markDecisionDocsStale.mockResolvedValue(0)
    mocks.findDecisionKnowledgeSource.mockResolvedValue(null)

    mocks.createDecision.mockImplementation(async (params) => {
      const inScope = decisions.filter((d) => d.projectId === params.projectId)
      const maxNum = inScope.reduce((max, d) => Math.max(max, d.number ?? 0), 0)
      const number = maxNum + 1
      const row = {
        ...params,
        number,
        currentRevision: 1,
        plan: params.planId ? { key: `KEY_${params.planId}` } : null,
        createdAt: params.createdAt ?? 1000n,
        updatedAt: params.updatedAt ?? 1000n,
      }
      decisions.push(row)
      revisions.push({
        decisionId: row.id,
        revision: 1,
        title: row.title,
        bodyMarkdown: row.bodyMarkdown,
        alternatives: row.alternatives,
        consequencesMarkdown: row.consequencesMarkdown,
        note: null,
        createdByUserId: params.revisionAuthor?.userId ?? null,
        createdByExecutionId: params.revisionAuthor?.executionId ?? null,
      })
      return row
    })

    mocks.updateDecision.mockImplementation(async (id, params) => {
      const existing = decisions.find((d) => d.id === id)
      if (!existing) throw new Error('Not found')
      let currentRevision = existing.currentRevision ?? 1
      if (params.revision) {
        currentRevision += 1
        revisions.push({
          decisionId: id,
          revision: currentRevision,
          title: params.title ?? existing.title,
          bodyMarkdown: params.bodyMarkdown ?? existing.bodyMarkdown,
          alternatives: params.alternatives ?? existing.alternatives,
          consequencesMarkdown:
            params.consequencesMarkdown ?? existing.consequencesMarkdown,
          note: params.revision.note,
          createdByUserId: params.revision.userId,
          createdByExecutionId: params.revision.executionId,
        })
      }
      const updated = {
        ...existing,
        ...params,
        currentRevision,
      }
      const index = decisions.findIndex((d) => d.id === id)
      decisions[index] = updated
      return updated
    })

    mocks.retrieveDecision.mockImplementation(async (_tenantId, id) => {
      return decisions.find((d) => d.id === id) ?? null
    })

    mocks.retrieveDecisionByNumber.mockImplementation(
      async (_tenantId, planId, num) => {
        return (
          decisions.find((d) => d.planId === planId && d.number === num) ?? null
        )
      }
    )
  })

  it('shares the project sequence across plans and runs, with a separate sequence in another project', async () => {
    const d1 = await createScopedDecision(
      'org_1',
      { planId: 'plan_A' },
      { kind: 'decision', title: 'Decision 1', bodyMarkdown: 'Markdown 1' }
    )
    expect(d1.error).toBeNull()
    expect(d1.data?.number).toBe(1)

    const d2 = await createScopedDecision(
      'org_1',
      { planId: 'plan_A' },
      { kind: 'decision', title: 'Decision 2', bodyMarkdown: 'Markdown 2' }
    )
    expect(d2.error).toBeNull()
    expect(d2.data?.number).toBe(2)

    const d3 = await createScopedDecision(
      'org_1',
      { planId: 'plan_B' },
      { kind: 'decision', title: 'Decision 3', bodyMarkdown: 'Markdown 3' }
    )
    expect(d3.error).toBeNull()
    expect(d3.data?.number).toBe(3)

    const d4 = await createDecision('org_1', 'run_1', {
      kind: 'decision',
      title: 'Run Decision 1',
      bodyMarkdown: 'Markdown 4',
    })
    expect(d4.error).toBeNull()
    expect(d4.data?.number).toBe(4)

    const d5 = await createDecision('org_1', 'run_1', {
      kind: 'decision',
      title: 'Run Decision 2',
      bodyMarkdown: 'Markdown 5',
    })
    expect(d5.error).toBeNull()
    expect(d5.data?.number).toBe(5)

    mocks.resolveRun.mockResolvedValueOnce({
      data: { id: 'run_2', projectId: 'prj_2', issueId: 'iss_2' },
      error: null,
    })
    const d6 = await createDecision('org_1', 'run_2', {
      kind: 'decision',
      title: 'Other Project Run Decision 1',
      bodyMarkdown: 'Markdown 6',
    })
    expect(d6.error).toBeNull()
    expect(d6.data?.number).toBe(1)
  })

  it('shows the project number and the Plan key, when present', async () => {
    const res = await createScopedDecision(
      'org_1',
      { planId: 'plan_A' },
      { kind: 'decision', title: 'Decision 1', bodyMarkdown: 'Markdown 1' }
    )
    expect(res.error).toBeNull()
    expect(res.data?.displayId).toBe('#0001')
    expect(res.data?.planKey).toBe('KEY_plan_A')

    const runRes = await createDecision('org_1', 'run_1', {
      kind: 'decision',
      title: 'Run Decision 1',
      bodyMarkdown: 'Markdown 1',
    })
    expect(runRes.error).toBeNull()
    expect(runRes.data?.displayId).toBe('#0002')
    expect(runRes.data?.planKey).toBeNull()
  })

  it('3. create writes revision 1 with the text fields', async () => {
    const res = await createScopedDecision(
      'org_1',
      { planId: 'plan_A' },
      {
        kind: 'decision',
        title: 'ADR Title',
        bodyMarkdown: 'Use PostgreSQL',
        category: 'architecture',
        alternatives: [
          { option: 'MySQL', reason: 'Less flexible' },
          { option: 'SQLite', reason: 'Not distributed' },
        ],
        consequencesMarkdown: 'Good reliability',
      },
      { actorUserId: 'usr_1', verifiedPersonId: 'usr_1' }
    )
    expect(res.error).toBeNull()
    expect(res.data?.currentRevision).toBe(1)
    expect(res.data?.category).toBe('architecture')
    expect(res.data?.alternatives).toEqual([
      { option: 'MySQL', reason: 'Less flexible' },
      { option: 'SQLite', reason: 'Not distributed' },
    ])
    expect(res.data?.consequencesMarkdown).toBe('Good reliability')

    expect(revisions).toHaveLength(1)
    expect(revisions[0]).toMatchObject({
      revision: 1,
      title: 'ADR Title',
      bodyMarkdown: 'Use PostgreSQL',
      alternatives: [
        { option: 'MySQL', reason: 'Less flexible' },
        { option: 'SQLite', reason: 'Not distributed' },
      ],
      consequencesMarkdown: 'Good reliability',
      createdByUserId: 'usr_1',
    })
  })

  it('4. update with a changed bodyMarkdown and a revisionNote writes revision 2 and sets currentRevision to 2; update with only status writes no revision; update with an unchanged title writes no revision', async () => {
    const created = await createScopedDecision(
      'org_1',
      { planId: 'plan_A' },
      {
        kind: 'decision',
        title: 'Initial Title',
        bodyMarkdown: 'Initial Markdown',
      }
    )
    expect(created.data?.currentRevision).toBe(1)
    expect(revisions).toHaveLength(1)

    // A: Update with changed bodyMarkdown and revisionNote -> writes revision 2
    const res1 = await updateDecision(
      'org_1',
      created.data!.id,
      {
        bodyMarkdown: 'Updated Markdown',
        revisionNote: 'Fix clarification',
      },
      { actorUserId: 'usr_editor', verifiedPersonId: 'usr_editor' }
    )
    expect(res1.error).toBeNull()
    expect(res1.data?.currentRevision).toBe(2)
    expect(revisions).toHaveLength(2)
    expect(revisions[1]).toMatchObject({
      revision: 2,
      bodyMarkdown: 'Updated Markdown',
      note: 'Fix clarification',
      createdByUserId: 'usr_editor',
    })

    // B: Update with only status -> writes no revision
    const res2 = await updateDecision(
      'org_1',
      created.data!.id,
      {
        status: 'accepted',
      },
      reviewer
    )
    expect(res2.error).toBeNull()
    expect(res2.data?.currentRevision).toBe(2)
    expect(revisions).toHaveLength(2)

    // C: Update with unchanged title -> writes no revision
    const res3 = await updateDecision('org_1', created.data!.id, {
      title: 'Initial Title',
    })
    expect(res3.error).toBeNull()
    expect(res3.data?.currentRevision).toBe(2)
    expect(revisions).toHaveLength(2)
  })

  it('5. transitions: proposed->accepted OK and sets decidedAt; accepted->proposed -> projects/decision-transition-invalid; rejected->accepted -> invalid; accepted->superseded without supersededById -> existing error; with a target in another project -> projects/decision-supersede-invalid', async () => {
    const created = await createScopedDecision(
      'org_1',
      { planId: 'plan_A' },
      { kind: 'decision', title: 'Decision 1', bodyMarkdown: 'Markdown 1' }
    )
    const id = created.data!.id

    // proposed -> accepted OK and sets decidedAt
    const acceptRes = await updateDecision(
      'org_1',
      id,
      { status: 'accepted' },
      { actorUserId: 'usr_approver', verifiedPersonId: 'usr_approver' }
    )
    expect(acceptRes.error).toBeNull()
    expect(acceptRes.data?.status).toBe('accepted')
    expect(typeof acceptRes.data?.decidedAt).toBe('number')
    expect(acceptRes.data?.decidedByUserId).toBe('usr_approver')

    // accepted -> proposed -> invalid
    const backToProposed = await updateDecision('org_1', id, {
      status: 'proposed',
    })
    expect(backToProposed.error?.code).toBe(
      'projects/decision-transition-invalid'
    )
    expect(backToProposed.error?.message).toContain(
      'A accepted Decision cannot become proposed'
    )

    // rejected -> accepted -> invalid
    const rejectedDec = await createScopedDecision(
      'org_1',
      { planId: 'plan_A' },
      {
        kind: 'decision',
        title: 'Decision To Reject',
        bodyMarkdown: 'Markdown',
      }
    )
    const rejectRes = await updateDecision('org_1', rejectedDec.data!.id, {
      status: 'rejected',
    })
    expect(rejectRes.error).toBeNull()
    expect(rejectRes.data?.status).toBe('rejected')

    const rejToAccepted = await updateDecision('org_1', rejectedDec.data!.id, {
      status: 'accepted',
    })
    expect(rejToAccepted.error?.code).toBe(
      'projects/decision-transition-invalid'
    )
    expect(rejToAccepted.error?.message).toContain(
      'A rejected Decision cannot become accepted'
    )

    // accepted -> superseded without supersededById -> existing error
    const noSupersededById = await updateDecision('org_1', id, {
      status: 'superseded',
    })
    expect(noSupersededById.error?.code).toBe('projects/invalid-request')
    expect(noSupersededById.error?.description).toBe(
      'Superseding a decision requires supersededById.'
    )

    // accepted -> superseded with target in another project -> projects/decision-supersede-invalid
    decisions.push({
      id: 'target_other_project',
      tenantId: 'ten_1',
      projectId: 'other_project',
      planId: null,
      number: 1,
      title: 'Target in other project',
      kind: 'decision',
      bodyMarkdown: 'M',
      status: 'accepted',
      createdAt: 1000n,
      updatedAt: 1000n,
    })
    const otherProjectTarget = await updateDecision('org_1', id, {
      status: 'superseded',
      supersededById: 'target_other_project',
    })
    expect(otherProjectTarget.error?.code).toBe(
      'projects/decision-supersede-invalid'
    )
    expect(otherProjectTarget.error?.message).toBe(
      'A Decision can only be superseded by a different, accepted or proposed Decision in the same project.'
    )

    // accepted -> superseded with valid target in same project -> succeeds
    decisions.push({
      id: 'target_same_project',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      planId: 'plan_A',
      number: 3,
      title: 'Target in same project',
      kind: 'decision',
      bodyMarkdown: 'M',
      status: 'proposed',
      createdAt: 1000n,
      updatedAt: 1000n,
    })
    const validSupersede = await updateDecision(
      'org_1',
      id,
      {
        status: 'superseded',
        supersededById: 'target_same_project',
      },
      reviewer
    )
    expect(validSupersede.error).toBeNull()
    expect(validSupersede.data?.status).toBe('superseded')
    expect(validSupersede.data?.supersededById).toBe('target_same_project')
  })

  it('6. create with status superseded -> invalid with from: new', async () => {
    const resRun = await createDecision('org_1', 'run_1', {
      kind: 'decision',
      title: 'Superseded Decision',
      bodyMarkdown: 'Markdown',
      status: 'superseded',
    })
    expect(resRun.error?.code).toBe('projects/decision-transition-invalid')
    expect(resRun.error?.message).toContain(
      'A new Decision cannot become superseded'
    )

    const resScoped = await createScopedDecision(
      'org_1',
      { planId: 'plan_A' },
      {
        kind: 'decision',
        title: 'Superseded Scoped Decision',
        bodyMarkdown: 'Markdown',
        status: 'superseded',
      }
    )
    expect(resScoped.error?.code).toBe('projects/decision-transition-invalid')
    expect(resScoped.error?.message).toContain(
      'A new Decision cannot become superseded'
    )
  })

  it('7. imported accepted create: provenance: imported, decidedAt null', async () => {
    const res = await createDecision(
      'org_1',
      'run_1',
      {
        kind: 'decision',
        title: 'Imported Decision',
        bodyMarkdown: 'Imported ADR',
        status: 'accepted',
        provenance: 'imported',
        sourceRef: 'docs/adr/001.md',
      },
      reviewer
    )
    expect(res.error).toBeNull()
    expect(res.data?.status).toBe('accepted')
    expect(res.data?.provenance).toBe('imported')
    expect(res.data?.sourceRef).toBe('docs/adr/001.md')
    expect(res.data?.decidedAt).toBeNull()
    expect(res.data?.decidedByExecutionId).toBeNull()
    expect(res.data?.decidedByUserId).toBeNull()
  })

  it('8. by number: D02 and 2 both resolve; D99 -> projects/decision-number-unknown', async () => {
    decisions.push({
      id: 'dec_num_2',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      planId: 'plan_A',
      number: 2,
      title: 'Decision 2',
      kind: 'decision',
      bodyMarkdown: 'Markdown 2',
      status: 'proposed',
      currentRevision: 1,
      createdAt: 1000n,
      updatedAt: 1000n,
      plan: { key: 'KEY_plan_A' },
    })

    const byD02 = await retrieveDecisionByNumber('org_1', 'plan_A', 'D02')
    expect(byD02.error).toBeNull()
    expect(byD02.data?.number).toBe(2)
    expect(byD02.data?.displayId).toBe('#0002')

    const by2 = await retrieveDecisionByNumber('org_1', 'plan_A', '2')
    expect(by2.error).toBeNull()
    expect(by2.data?.number).toBe(2)

    const byD99 = await retrieveDecisionByNumber('org_1', 'plan_A', 'D99')
    expect(byD99.error?.code).toBe('projects/decision-number-unknown')
    expect(byD99.error?.message).toBe('Plan plan_A has no Decision D99.')
  })

  it('9. staleness: text revision marks linked docs; status proposed->accepted does not; superseded and rejected mark docs (10a)', async () => {
    const created = await createScopedDecision(
      'org_1',
      { planId: 'plan_A' },
      {
        kind: 'decision',
        title: 'Decision Stale Test',
        bodyMarkdown: 'Initial Markdown',
      }
    )
    const id = created.data!.id

    mocks.markDecisionDocsStale.mockClear()

    // Status change from proposed to accepted: does NOT mark docs stale
    const accepted = await updateDecision(
      'org_1',
      id,
      { status: 'accepted' },
      reviewer
    )
    expect(accepted.error).toBeNull()
    expect(mocks.markDecisionDocsStale).not.toHaveBeenCalled()

    // Text revision on accepted decision: DOES mark docs stale
    const revised = await updateDecision('org_1', id, {
      bodyMarkdown: 'Updated Markdown Content',
    })
    expect(revised.error).toBeNull()
    expect(mocks.markDecisionDocsStale).toHaveBeenCalledWith('ten_1', id)

    mocks.markDecisionDocsStale.mockClear()

    // Target decision for superseding
    const target = await createScopedDecision(
      'org_1',
      { planId: 'plan_A' },
      { kind: 'decision', title: 'Successor Decision', bodyMarkdown: 'New Way' }
    )
    const targetId = target.data!.id

    // Superseding an accepted decision: DOES mark docs stale
    const superseded = await updateDecision(
      'org_1',
      id,
      {
        status: 'superseded',
        supersededById: targetId,
      },
      reviewer
    )
    expect(superseded.error).toBeNull()
    expect(mocks.markDecisionDocsStale).toHaveBeenCalledWith('ten_1', id)

    mocks.markDecisionDocsStale.mockClear()

    // Rejecting a proposed decision: DOES mark docs stale
    const toReject = await createScopedDecision(
      'org_1',
      { planId: 'plan_A' },
      {
        kind: 'decision',
        title: 'Decision To Reject',
        bodyMarkdown: 'Reject Me',
      }
    )
    const rejectId = toReject.data!.id
    const rejected = await updateDecision('org_1', rejectId, {
      status: 'rejected',
    })
    expect(rejected.error).toBeNull()
    expect(mocks.markDecisionDocsStale).toHaveBeenCalledWith('ten_1', rejectId)
  })

  it('10. pending supersede link on a proposed Decision stores supersededById without changing status and validates the target', async () => {
    const older = await createScopedDecision(
      'org_1',
      { planId: 'plan_A' },
      {
        title: 'Older Decision',
        kind: 'decision',
        bodyMarkdown: 'Original choice',
      }
    )
    const newer = await createScopedDecision(
      'org_1',
      { planId: 'plan_A' },
      {
        title: 'Newer Decision',
        kind: 'decision',
        bodyMarkdown: 'Replacement choice',
      }
    )
    const olderId = older.data!.id
    const newerId = newer.data!.id

    // Proposed -> superseded still fails with 422 transition error.
    const directSupersede = await updateDecision('org_1', olderId, {
      status: 'superseded',
      supersededById: newerId,
    })
    expect(directSupersede.error?.code).toBe(
      'projects/decision-transition-invalid'
    )

    // Invalid pending target (self or other project) fails with decision-supersede-invalid.
    const selfLink = await updateDecision('org_1', olderId, {
      supersededById: olderId,
    })
    expect(selfLink.error?.code).toBe('projects/decision-supersede-invalid')

    decisions.push({
      id: 'target_foreign_pending',
      tenantId: 'ten_1',
      projectId: 'other_project',
      planId: null,
      number: 99,
      title: 'Other project',
      kind: 'decision',
      bodyMarkdown: 'Other',
      status: 'proposed',
      createdAt: 1000n,
      updatedAt: 1000n,
    })
    const foreignLink = await updateDecision('org_1', olderId, {
      supersededById: 'target_foreign_pending',
    })
    expect(foreignLink.error?.code).toBe('projects/decision-supersede-invalid')

    // Valid pending supersede link on proposed Decision succeeds and keeps status proposed.
    const pending = await updateDecision('org_1', olderId, {
      supersededById: newerId,
    })
    expect(pending.error).toBeNull()
    expect(pending.data?.status).toBe('proposed')
    expect(pending.data?.supersededById).toBe(newerId)
  })
})
