import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  tenant: vi.fn(),
  run: vi.fn(),
  session: vi.fn(),
  authorization: vi.fn(),
  record: vi.fn(),
  known: vi.fn(),
  mark: vi.fn(),
  sync: vi.fn(),
}))
vi.mock('../issues/index.js', () => ({
  retrieve: vi.fn(async () => ({ data: { labels: [] }, error: null })),
}))
vi.mock('../delivery/index.js', () => ({
  resolveEnabledTenant: mocks.tenant,
  resolveRun: mocks.run,
  assertRunMutable: () => null,
}))
vi.mock('../harness-sessions/index.js', () => ({
  retrieveSession: mocks.session,
  currentAuthorization: mocks.authorization,
}))
vi.mock('./native-checklist.repository.js', () => ({
  recordSnapshot: mocks.record,
  knownIdentities: mocks.known,
  markSnapshot: mocks.mark,
}))
vi.mock('./run-task.service.js', () => ({ syncTasks: mocks.sync }))
const { ingestNativeChecklist } = await import('./native-checklist.service.js')
const source = {
  harnessKey: 'muse-code',
  sessionId: 'session-a',
  listId: 'native-todos',
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.tenant.mockResolvedValue({ data: { id: 'tenant-a' }, error: null })
  mocks.run.mockResolvedValue({
    data: { id: 'run-a', issueId: 'issue-a', projectId: 'project-a' },
    error: null,
  })
  mocks.session.mockResolvedValue({
    data: {
      id: 'session-a',
      status: 'active',
      projectId: 'project-a',
      harnessKey: 'muse-code',
    },
    error: null,
  })
  mocks.authorization.mockResolvedValue({
    data: {
      permission: { authorizedActions: ['implement'], prohibitions: [] },
    },
    error: null,
  })
  mocks.record.mockResolvedValue({ id: 'raw-a' })
  mocks.known.mockResolvedValue([])
  mocks.sync.mockResolvedValue({ data: { revision: 1 }, error: null })
})

describe('native checklist semantic projection', () => {
  it('preserves bad raw titles and excludes them even with explicit work hints', async () => {
    const tasks = [
      {
        externalTaskId: 'a',
        title: 'Verify Live presence',
        taskClass: 'work' as const,
      },
      {
        externalTaskId: 'b',
        title: 'Implement phase 1: runtime work',
        taskClass: 'work' as const,
      },
      {
        externalTaskId: 'c',
        title: 'Map Muse events',
        activeForm: 'Mapping Muse events',
        status: 'in-progress' as const,
      },
    ]
    const result = await ingestNativeChecklist('org-a', 'run-a', {
      source,
      tasks,
    })
    expect(result.error).toBeNull()
    expect(mocks.record).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [
          expect.objectContaining({
            title: tasks[0]!.title,
            effectiveTaskClass: 'system',
            headlineEligible: false,
          }),
          expect.objectContaining({
            title: tasks[1]!.title,
            lintCodes: ['TASK_STRUCTURAL_WRAPPER'],
            headlineEligible: false,
          }),
          expect.objectContaining({
            title: tasks[2]!.title,
            headlineEligible: true,
          }),
        ],
      })
    )
    expect(mocks.sync).toHaveBeenCalledWith(
      'org-a',
      'run-a',
      expect.objectContaining({
        authoritative: true,
        tasks: [
          expect.objectContaining({
            externalTaskId: 'c',
            title: 'Map Muse events',
          }),
        ],
      })
    )
    expect(mocks.mark).toHaveBeenCalledWith('raw-a', 'synced')
  })
  it('fails closed for record-only authorization before either raw or semantic writes', async () => {
    mocks.authorization.mockResolvedValue({
      data: { permission: { authorizedActions: ['record'], prohibitions: [] } },
      error: null,
    })
    const result = await ingestNativeChecklist('org-a', 'run-a', {
      source,
      tasks: [],
    })
    expect(result.error?.code).toBe('projects/authorization-denied')
    expect(mocks.record).not.toHaveBeenCalled()
    expect(mocks.sync).not.toHaveBeenCalled()
  })
  it('retains raw evidence and records degraded sync when semantic projection fails', async () => {
    mocks.sync.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/run-immutable',
        message: 'Run completed during projection.',
      },
    })
    const result = await ingestNativeChecklist('org-a', 'run-a', {
      source,
      tasks: [],
    })
    expect(result.error?.code).toBe('projects/run-immutable')
    expect(mocks.record).toHaveBeenCalledOnce()
    expect(mocks.mark).toHaveBeenCalledWith('raw-a', 'degraded')
  })
})
