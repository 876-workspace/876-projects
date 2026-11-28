import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveTenant: vi.fn(),
  resolveProject: vi.fn(),
  resolvePlanId: vi.fn(),
  validateExecutionAuthor: vi.fn(),
  repo: {
    listPhases: vi.fn(),
    countBriefsByPhase: vi.fn(),
    retrievePhase: vi.fn(),
    maxPhaseNumber: vi.fn(),
    phaseNumberExists: vi.fn(),
    issueIdsInProject: vi.fn(),
    createPhase: vi.fn(),
    updatePhase: vi.fn(),
    replacePhaseIssues: vi.fn(),
    createNote: vi.fn(),
    listNotes: vi.fn(),
    resolveBlockerNote: vi.fn(),
  },
}))

vi.mock('../tenants/index.js', () => ({ resolveTenant: mocks.resolveTenant }))
vi.mock('../projects/index.js', () => ({
  resolveProject: mocks.resolveProject,
}))
vi.mock('./plans.reads.js', () => ({ resolvePlanId: mocks.resolvePlanId }))
vi.mock('../collaboration/index.js', () => ({
  validateExecutionAuthor: mocks.validateExecutionAuthor,
}))
vi.mock('./plan-phases.repository.js', () => ({
  ...mocks.repo,
  isUniqueViolation: (error: unknown) =>
    (error as { code?: string } | null)?.code === 'P2002',
}))

import * as service from './plan-phases.service.js'
import * as repository from './plan-phases.repository.js'

function phaseRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'pphase_1',
    tenantId: 'ten_1',
    projectId: 'prj_1',
    planId: 'plan_1',
    number: 1,
    title: 'Schema',
    objectiveMarkdown: '',
    status: 'planned',
    position: 1,
    createdByUserId: null,
    createdByExecutionId: null,
    createdAt: 10n,
    updatedAt: 10n,
    issues: [],
    ...overrides,
  }
}

const uniqueViolation = Object.assign(new Error('unique'), { code: 'P2002' })

beforeEach(() => {
  vi.resetAllMocks()
  mocks.resolveTenant.mockResolvedValue({ id: 'ten_1' })
  mocks.resolveProject.mockResolvedValue({ id: 'prj_1' })
  mocks.resolvePlanId.mockResolvedValue({
    plan: { id: 'plan_1', status: 'active' },
  })
  mocks.validateExecutionAuthor.mockResolvedValue(null)
  mocks.repo.countBriefsByPhase.mockResolvedValue(new Map())
  mocks.repo.issueIdsInProject.mockImplementation(
    async (_t: string, _p: string, ids: string[]) => new Set(ids)
  )
  mocks.repo.createPhase.mockImplementation(
    async (params: { number: number; issueIds: string[] }) => ({
      status: 'ok' as const,
      row: phaseRow({
        number: params.number,
        issues: params.issueIds.map((issueId) => ({ issueId })),
      }),
    })
  )
})

describe('phase numbering', () => {
  it('takes the next number in the Plan when none is given', async () => {
    mocks.repo.maxPhaseNumber.mockResolvedValue(3)
    const result = await service.createPhase('org', 'prj_1', 'plan_1', {
      title: 'Next',
    })
    expect(result.error).toBeNull()
    expect(mocks.repo.createPhase).toHaveBeenCalledWith(
      expect.objectContaining({ number: 4, planId: 'plan_1' })
    )
    expect(result.data).toMatchObject({ number: 4, name: 'Phase 4' })
  })

  it('refuses a number that is already taken in the Plan', async () => {
    mocks.repo.phaseNumberExists.mockResolvedValue(true)
    const result = await service.createPhase('org', 'prj_1', 'plan_1', {
      title: 'Dup',
      number: 2,
    })
    expect(result.error?.code).toBe('projects/plan-phase-number-conflict')
    expect(mocks.repo.createPhase).not.toHaveBeenCalled()
  })

  it('maps a racing unique violation on an explicit number to a conflict', async () => {
    mocks.repo.phaseNumberExists.mockResolvedValue(false)
    mocks.repo.createPhase.mockRejectedValueOnce(uniqueViolation)
    const result = await service.createPhase('org', 'prj_1', 'plan_1', {
      title: 'Race',
      number: 2,
    })
    expect(result.error?.code).toBe('projects/plan-phase-number-conflict')
  })

  it('retries an automatic number that loses a race', async () => {
    mocks.repo.maxPhaseNumber.mockResolvedValueOnce(1).mockResolvedValueOnce(2)
    mocks.repo.createPhase.mockRejectedValueOnce(uniqueViolation)
    const result = await service.createPhase('org', 'prj_1', 'plan_1', {
      title: 'Retry',
    })
    expect(result.error).toBeNull()
    expect(result.data?.number).toBe(3)
    expect(mocks.repo.createPhase).toHaveBeenCalledTimes(2)
  })
})

describe('phase issue links', () => {
  it('rejects Issues outside the Plan project on create', async () => {
    mocks.repo.issueIdsInProject.mockResolvedValue(new Set(['iss_ok']))
    mocks.repo.maxPhaseNumber.mockResolvedValue(0)
    const result = await service.createPhase('org', 'prj_1', 'plan_1', {
      title: 'Linked',
      issueIds: ['iss_ok', 'iss_other_project'],
    })
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(mocks.repo.issueIdsInProject).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      ['iss_ok', 'iss_other_project']
    )
    expect(mocks.repo.createPhase).not.toHaveBeenCalled()
  })

  it('replaces the link set with the de-duplicated Issues', async () => {
    mocks.repo.retrievePhase.mockResolvedValue(phaseRow())
    mocks.repo.replacePhaseIssues.mockResolvedValue({
      status: 'ok',
      row: phaseRow({ issues: [{ issueId: 'iss_1' }, { issueId: 'iss_2' }] }),
    })
    const result = await service.setPhaseIssues(
      'org',
      'prj_1',
      'plan_1',
      'pphase_1',
      ['iss_1', 'iss_2', 'iss_1']
    )
    expect(result.error).toBeNull()
    expect(mocks.repo.replacePhaseIssues).toHaveBeenCalledWith(
      'ten_1',
      'plan_1',
      'pphase_1',
      ['iss_1', 'iss_2'],
      expect.any(BigInt)
    )
    expect(result.data?.issueIds).toEqual(['iss_1', 'iss_2'])
  })

  it('leaves existing links untouched when a replacement Issue is foreign', async () => {
    mocks.repo.retrievePhase.mockResolvedValue(phaseRow())
    mocks.repo.issueIdsInProject.mockResolvedValue(new Set())
    const result = await service.setPhaseIssues(
      'org',
      'prj_1',
      'plan_1',
      'pphase_1',
      ['iss_foreign']
    )
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(mocks.repo.replacePhaseIssues).not.toHaveBeenCalled()
  })

  it('reports an unknown phase', async () => {
    mocks.repo.retrievePhase.mockResolvedValue(null)
    const result = await service.setPhaseIssues(
      'org',
      'prj_1',
      'plan_1',
      'missing',
      []
    )
    expect(result.error?.code).toBe('projects/plan-phase-not-found')
  })
})

describe('phase notes', () => {
  beforeEach(() => {
    mocks.repo.retrievePhase.mockResolvedValue(phaseRow())
  })

  it('appends a note and checks the Issue belongs to the project', async () => {
    mocks.repo.createNote.mockImplementation(async (params: object) => ({
      status: 'ok' as const,
      row: {
        ...params,
        createdAt: 5n,
      },
    }))
    const result = await service.addNote('org', 'prj_1', 'plan_1', 'pphase_1', {
      kind: 'checkpoint',
      bodyMarkdown: 'Schema done',
      issueId: 'iss_1',
      authorExecutionId: 'exe_1',
    })
    expect(result.error).toBeNull()
    expect(mocks.repo.issueIdsInProject).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      ['iss_1']
    )
    expect(mocks.validateExecutionAuthor).toHaveBeenCalledWith(
      'org',
      'prj_1',
      null,
      'exe_1'
    )
    expect(result.data).toMatchObject({
      object: 'projects.phase-note',
      kind: 'checkpoint',
      phaseId: 'pphase_1',
    })
  })

  it('lets signed-in options.actorUserId win over input.authorUserId so a person cannot post a phase note as someone else', async () => {
    mocks.repo.createNote.mockImplementation(async (params: object) => ({
      status: 'ok' as const,
      row: {
        ...params,
        createdAt: 10n,
      },
    }))
    const signedIn = await service.addNote(
      'org',
      'prj_1',
      'plan_1',
      'pphase_1',
      {
        kind: 'progress',
        bodyMarkdown: 'Real person note',
        authorUserId: 'user_spoofed',
      },
      { actorUserId: 'user_signed_in' }
    )
    expect(signedIn.error).toBeNull()
    expect(signedIn.data?.authorUserId).toBe('user_signed_in')
    expect(mocks.repo.createNote).toHaveBeenCalledWith(
      expect.objectContaining({ authorUserId: 'user_signed_in' })
    )

    const serviceCall = await service.addNote(
      'org',
      'prj_1',
      'plan_1',
      'pphase_1',
      {
        kind: 'progress',
        bodyMarkdown: 'Attested service note',
        authorUserId: 'user_service_attested',
      },
      { actorUserId: null }
    )
    expect(serviceCall.error).toBeNull()
    expect(serviceCall.data?.authorUserId).toBe('user_service_attested')
  })

  it('lists newest first with the requested limit', async () => {
    mocks.repo.listNotes.mockResolvedValue([])
    await service.listNotes('org', 'prj_1', 'plan_1', 'pphase_1', 5)
    expect(mocks.repo.listNotes).toHaveBeenCalledWith('ten_1', 'pphase_1', 5)
  })

  it('exposes no update or delete operation for notes (only blocker resolution)', async () => {
    const actual = await vi.importActual<typeof repository>(
      './plan-phases.repository.js'
    )
    const noteOps = (module: object) =>
      Object.keys(module)
        .filter((name) => /note/i.test(name))
        .sort()
    expect(noteOps(service)).toEqual([
      'addNote',
      'listNotes',
      'resolveNote',
      'serializeNote',
    ])
    expect(noteOps(actual)).toEqual([
      'createNote',
      'listNotes',
      'resolveBlockerNote',
    ])
  })

  it('rejects a note whose briefId or briefRevisionId does not belong to this phase (Item 8)', async () => {
    mocks.repo.createNote.mockResolvedValueOnce({ status: 'invalid-brief' })
    const badBrief = await service.addNote('org', 'prj_1', 'plan_1', 'pphase_1', {
      kind: 'progress',
      bodyMarkdown: 'Cross-project attempt',
      briefId: 'impbrf_other_project',
    })
    expect(badBrief.error?.code).toBe('projects/invalid-request')

    mocks.repo.createNote.mockResolvedValueOnce({ status: 'invalid-revision' })
    const badRev = await service.addNote('org', 'prj_1', 'plan_1', 'pphase_1', {
      kind: 'progress',
      bodyMarkdown: 'Wrong revision',
      briefId: 'impbrf_1',
      briefRevisionId: 'impbrfr_other_brief',
    })
    expect(badRev.error?.code).toBe('projects/invalid-request')
  })

  it('resolves blocker notes and refuses non-blockers, missing notes, and completed plans (Item 3)', async () => {
    mocks.repo.resolveBlockerNote.mockResolvedValueOnce('resolved')
    const okRes = await service.resolveNote(
      'org',
      'prj_1',
      'plan_1',
      'pphase_1',
      'pnote_blocker'
    )
    expect(okRes.error).toBeNull()
    expect(okRes.data).toEqual({ id: 'pnote_blocker', resolved: true })

    mocks.repo.resolveBlockerNote.mockResolvedValueOnce('not-a-blocker')
    const notBlocker = await service.resolveNote(
      'org',
      'prj_1',
      'plan_1',
      'pphase_1',
      'pnote_progress'
    )
    expect(notBlocker.error?.code).toBe('projects/invalid-request')

    mocks.repo.resolveBlockerNote.mockResolvedValueOnce('not-found')
    const missing = await service.resolveNote(
      'org',
      'prj_1',
      'plan_1',
      'pphase_1',
      'pnote_missing'
    )
    expect(missing.error?.code).toBe('projects/not-found')

    mocks.repo.resolveBlockerNote.mockResolvedValueOnce('completed-run')
    const txCompleted = await service.resolveNote(
      'org',
      'prj_1',
      'plan_1',
      'pphase_1',
      'pnote_blocker'
    )
    expect(txCompleted.error?.code).toBe('plan/completed')
    expect(txCompleted.error?.httpStatus).toBe(422)
    expect(mocks.repo.resolveBlockerNote).toHaveBeenLastCalledWith({
      tenantId: 'ten_1',
      planId: 'plan_1',
      phaseId: 'pphase_1',
      noteId: 'pnote_blocker',
      at: expect.any(BigInt),
    })

    mocks.resolvePlanId.mockResolvedValueOnce({
      plan: { id: 'plan_1', status: 'completed' },
    })
    const completed = await service.resolveNote(
      'org',
      'prj_1',
      'plan_1',
      'pphase_1',
      'pnote_blocker'
    )
    expect(completed.error?.code).toBe('plan/completed')
  })
})

describe('phase progress', () => {
  it('computes progress counts for a phase with completed, failed, running and canceled Briefs', async () => {
    mocks.repo.listPhases.mockResolvedValue([phaseRow({ id: 'pphase_1' })])
    mocks.repo.countBriefsByPhase.mockResolvedValue(
      new Map([
        [
          'pphase_1',
          [
            { status: 'completed', count: 1 },
            { status: 'failed', count: 1 },
            { status: 'running', count: 1 },
            { status: 'canceled', count: 1 },
          ],
        ],
      ])
    )

    const result = await service.listPhases('org', 'prj_1', 'plan_1')
    expect(result.error).toBeNull()
    expect(mocks.repo.countBriefsByPhase).toHaveBeenCalledWith('ten_1', [
      'pphase_1',
    ])
    expect(result.data?.[0]?.progress).toEqual({
      briefs: 4,
      completed: 1,
      failed: 1,
      open: 1,
    })
  })
})

describe('plan immutability on phase writes', () => {
  it('N04: maps transactional completed-run rejections to plan/completed across createPhase, updatePhase, setPhaseIssues, and addNote even when resolvePlan saw active', async () => {
    mocks.repo.retrievePhase.mockResolvedValue(phaseRow())
    mocks.repo.maxPhaseNumber.mockResolvedValue(1)
    mocks.repo.createPhase.mockResolvedValue({ status: 'completed-run' })
    mocks.repo.updatePhase.mockResolvedValue({ status: 'completed-run' })
    mocks.repo.replacePhaseIssues.mockResolvedValue({ status: 'completed-run' })
    mocks.repo.createNote.mockResolvedValue({ status: 'completed-run' })

    const created = await service.createPhase('org', 'prj_1', 'plan_1', {
      title: 'Blocked',
    })
    expect(created.error?.code).toBe('plan/completed')
    expect(created.error?.httpStatus).toBe(422)
    expect(mocks.repo.createPhase).toHaveBeenCalledTimes(1)

    const updated = await service.updatePhase(
      'org',
      'prj_1',
      'plan_1',
      'pphase_1',
      { title: 'Blocked' }
    )
    expect(updated.error?.code).toBe('plan/completed')
    expect(mocks.repo.updatePhase).toHaveBeenCalledWith(
      'ten_1',
      'plan_1',
      'pphase_1',
      expect.objectContaining({ title: 'Blocked' })
    )

    const linked = await service.setPhaseIssues(
      'org',
      'prj_1',
      'plan_1',
      'pphase_1',
      ['iss_1']
    )
    expect(linked.error?.code).toBe('plan/completed')
    expect(mocks.repo.replacePhaseIssues).toHaveBeenCalledWith(
      'ten_1',
      'plan_1',
      'pphase_1',
      ['iss_1'],
      expect.any(BigInt)
    )

    const noted = await service.addNote(
      'org',
      'prj_1',
      'plan_1',
      'pphase_1',
      { kind: 'checkpoint', bodyMarkdown: 'Blocked' }
    )
    expect(noted.error?.code).toBe('plan/completed')
    expect(mocks.repo.createNote).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'ten_1',
        planId: 'plan_1',
        phaseId: 'pphase_1',
      })
    )
  })

  it('rejects phase writes with plan/completed when the plan status itself is completed', async () => {
    mocks.resolvePlanId.mockResolvedValue({
      plan: { id: 'plan_1', status: 'completed' },
    })

    const created = await service.createPhase('org', 'prj_1', 'plan_1', {
      title: 'Blocked',
    })
    expect(created.error?.code).toBe('plan/completed')
    expect(mocks.repo.createPhase).not.toHaveBeenCalled()
  })
})
