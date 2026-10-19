import { beforeEach, expect, it, vi } from 'vitest'
import { resumeSection } from './development-resume.context.js'

const mocks = vi.hoisted(() => ({
  tenant: vi.fn(),
  run: vi.fn(),
  rows: vi.fn(),
  byIssue: vi.fn(),
  candidates: vi.fn(),
  executions: vi.fn(),
  native: vi.fn(),
  session: vi.fn(),
  authorization: vi.fn(),
  createSession: vi.fn(),
  issue: vi.fn(),
  project: vi.fn(),
  create: vi.fn(),
  start: vi.fn(),
  matches: vi.fn(),
  admission: vi.fn(),
  lease: vi.fn(),
  context: vi.fn(),
  lineage: vi.fn(),
}))
vi.mock('./delivery.service.js', () => ({
  resolveEnabledTenant: mocks.tenant,
  retrieveRun: mocks.run,
}))
vi.mock('./delivery.repository.js', () => ({
  retrieveRun: mocks.rows,
  listRunsByIssue: mocks.byIssue,
  listExecutionsByRun: mocks.executions,
}))
vi.mock('./development-resume.repository.js', () => ({
  findResumeRuns: mocks.candidates,
  resumeExecutionLineage: mocks.lineage,
}))
vi.mock('../harness-sessions/index.js', () => ({
  findNativeSessions: mocks.native,
  retrieveSessionRow: mocks.session,
  currentAuthorization: mocks.authorization,
  createOrResumeSession: mocks.createSession,
}))
vi.mock('../issues/index.js', () => ({ retrieve: mocks.issue }))
vi.mock('../projects/index.js', () => ({ retrieve: mocks.project }))
vi.mock('./delivery.execution-service.js', () => ({
  createExecution: mocks.create,
  updateExecution: mocks.start,
  executionRuntimeContinuation: mocks.matches,
}))
vi.mock('./delivery.serializers.js', () => ({
  serializeRun: (value: unknown) => value,
  serializeExecution: (value: unknown) => value,
}))
vi.mock('./delivery.admission.service.js', () => ({
  deriveExecutionAdmission: mocks.admission,
  leaseCoversExecution: mocks.lease,
}))
vi.mock('./development-resume.reads.js', () => ({
  loadResumeContext: mocks.context,
}))
const { resumeDevelopment } = await import('./development-resume.service.js')
const run = {
  id: 'imprun_1',
  issueId: 'iss_1',
  projectId: 'prj_1',
  number: 1,
  status: 'implementing',
  strategy: 'direct',
  baseBranch: 'main',
  workingBranch: 'work',
  planId: 'plan_1',
  planRevisionId: 'revision_1',
}
const native = { id: 'hses_1', harnessKey: 'codex', projectId: 'prj_1' }
const execution = {
  id: 'agex_1',
  harnessSessionId: native.id,
  parentExecutionId: null,
  status: 'running',
  createdAt: 1,
}
const request = {
  ref: 'TRI-2',
  nativeSession: { harness: 'codex', sessionId: 'native_1' },
}
const ok = (data: unknown) => ({ data, error: null })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tenant.mockResolvedValue(ok({ id: 'tenant_1' }))
  mocks.run.mockResolvedValue(ok(run))
  mocks.rows.mockResolvedValue(run)
  mocks.byIssue.mockResolvedValue([run])
  mocks.candidates.mockResolvedValue([run])
  mocks.native.mockResolvedValue([native])
  mocks.session.mockResolvedValue({ metadata: { leaseObservedAt: 10 } })
  mocks.authorization.mockResolvedValue(
    ok({ permission: { authorizedActions: ['implement'], prohibitions: [] } })
  )
  mocks.issue.mockResolvedValue(
    ok({ id: 'iss_1', identifier: 'TRI-2', projectId: 'prj_1' })
  )
  mocks.project.mockResolvedValue(
    ok({ id: 'prj_1', key: 'TRI', name: 'Projects' })
  )
  mocks.executions.mockResolvedValue([execution])
  mocks.matches.mockReturnValue('reuse')
  mocks.create.mockResolvedValue(
    ok({ ...execution, id: 'agex_2', status: 'queued' })
  )
  mocks.start.mockResolvedValue(ok({ ...execution, id: 'agex_2' }))
  mocks.admission.mockResolvedValue(
    ok({ state: 'admitted', presenceObservedAt: 10 })
  )
  mocks.lease.mockReturnValue(true)
  mocks.lineage.mockImplementation(
    async (_tenant, _run, _execution, predecessor) => predecessor ?? null
  )
  mocks.context.mockResolvedValue({
    sections: {
      issue: resumeSection({ id: 'iss_1' }),
      plan: resumeSection({ id: 'plan_1' }),
      tasks: resumeSection({ open: [] }),
      verification: resumeSection({ pending: 0 }),
    },
    warnings: [],
  })
})

it('restores a TRI-2-shaped assignment in one coordinator call without registration or discovery mutations', async () => {
  const result = await resumeDevelopment('org', request)
  expect(result.error).toBeNull()
  expect(result.data).toMatchObject({
    status: 'ready',
    nextAction: 'inspect_repository',
    assignment: {
      run: { id: run.id, status: 'implementing', planRevisionId: 'revision_1' },
    },
    runtime: {
      executionId: 'agex_1',
      reusedExecution: true,
      presence: 'live',
      admission: 'admitted',
    },
  })
  expect(Object.keys(result.data!.implementationContext)).toEqual([
    'issue',
    'plan',
    'tasks',
    'verification',
  ])
  expect(mocks.create).not.toHaveBeenCalled()
  expect(mocks.start).not.toHaveBeenCalled()
  expect(mocks.createSession).not.toHaveBeenCalled()
})

it('returns ambiguity before session or execution mutations', async () => {
  mocks.byIssue.mockResolvedValue([run, { ...run, id: 'imprun_2', number: 2 }])
  const result = await resumeDevelopment('org', request)
  expect(result.data).toMatchObject({
    status: 'ambiguous',
    code: 'projects/resume-assignment-ambiguous',
    candidates: [{ runId: 'imprun_1' }, { runId: 'imprun_2' }],
  })
  expect(mocks.createSession).not.toHaveBeenCalled()
  expect(mocks.create).not.toHaveBeenCalled()
})

it('refines previously unknown identity without replacing the same runtime', async () => {
  mocks.matches.mockReturnValue('refine')
  mocks.start.mockResolvedValue(ok(execution))
  const result = await resumeDevelopment('org', {
    ...request,
    runtime: { rawModelIdentifier: 'GPT-6' },
  })
  expect(result.data?.runtime).toMatchObject({
    executionId: execution.id,
    reusedExecution: true,
  })
  expect(mocks.start).toHaveBeenCalledWith('org', execution.id, {
    runtime: { rawModelIdentifier: 'GPT-6', harnessKey: 'codex' },
  })
  expect(mocks.create).not.toHaveBeenCalled()
})

it('returns actionable assignment-not-found without creating runtime records', async () => {
  mocks.run.mockResolvedValue({
    data: null,
    error: { code: 'projects/run-not-found' },
  })
  expect(
    (await resumeDevelopment('org', { ...request, runId: 'missing' })).data
  ).toMatchObject({
    status: 'not-found',
    code: 'projects/resume-assignment-not-found',
    nextAction: 'select_assignment',
    retryable: false,
  })
  expect(mocks.create).not.toHaveBeenCalled()
})

it('does not silently resume a terminal explicitly selected Run', async () => {
  mocks.rows.mockResolvedValue({ ...run, status: 'completed' })
  const result = await resumeDevelopment('org', { ...request, runId: run.id })
  expect(result.data).toMatchObject({
    status: 'terminal',
    nextAction: 'new_run',
  })
  expect(mocks.create).not.toHaveBeenCalled()
})

it('creates a successor on the same Run for a changed runtime and preserves lineage', async () => {
  mocks.matches.mockReturnValue('successor')
  const result = await resumeDevelopment('org', request)
  expect(result.data?.runtime).toMatchObject({
    executionId: 'agex_2',
    predecessorExecutionId: 'agex_1',
    reusedExecution: false,
  })
  expect(mocks.create).toHaveBeenCalledWith(
    'org',
    run.id,
    expect.objectContaining({
      harnessSessionId: native.id,
      role: 'implementer',
    })
  )
  expect(mocks.start).toHaveBeenCalledWith('org', 'agex_2', {
    status: 'running',
  })
})

it('preserves takeover fencing when a fresh predecessor rejects the running transition', async () => {
  mocks.matches.mockReturnValue('successor')
  mocks.start.mockResolvedValue({
    data: null,
    error: { code: 'projects/invalid-execution-transition' },
  })
  const result = await resumeDevelopment('org', request)
  expect(result.data).toMatchObject({
    code: 'projects/resume-runtime-busy',
    nextAction: 'wait_for_runtime_owner',
    blocking: true,
  })
  expect(mocks.context).not.toHaveBeenCalled()
})

it('requires explicit current authorization before creating an Execution', async () => {
  mocks.authorization.mockResolvedValue(
    ok({ permission: { authorizedActions: [], prohibitions: [] } })
  )
  const result = await resumeDevelopment('org', request)
  expect(result.data?.status).toBe('authorization-required')
  expect(mocks.create).not.toHaveBeenCalled()
})

it('returns a concrete repair outcome when observed presence is missing', async () => {
  mocks.admission.mockResolvedValue(
    ok({ state: 'no_signal', presenceObservedAt: null })
  )
  expect((await resumeDevelopment('org', request)).data).toMatchObject({
    status: 'runtime-repair-required',
    code: 'projects/resume-presence-degraded',
    nextAction: 'runtime_repair',
    blocking: true,
  })
})

it('resolves native binding before stable source lookup and returns deltas only for the same Execution', async () => {
  const first = await resumeDevelopment('org', {
    nativeSession: request.nativeSession,
    sourceRef: 'source',
  })
  expect(mocks.candidates).toHaveBeenCalledTimes(1)
  expect(mocks.candidates).toHaveBeenCalledWith('tenant_1', {
    sessionIds: [native.id],
  })
  const next = await resumeDevelopment('org', {
    ...request,
    knownContextVersion: first.data!.contextVersion!,
  })
  expect(next.data).toMatchObject({ delta: true, implementationContext: {} })
  mocks.matches.mockReturnValue('successor')
  const takeover = await resumeDevelopment('org', {
    ...request,
    knownContextVersion: first.data!.contextVersion!,
  })
  expect(takeover.data?.delta).toBe(false)
})
