import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DelegationTokenClaims } from '@876/projects/contracts'

const verify = vi.hoisted(() => vi.fn())
const ceiling = vi.hoisted(() => vi.fn())
vi.mock('../delivery.delegation-service.js', () => ({
  verifyDelegationToken: verify,
  delegationTokenOwnedByParent: vi.fn(),
}))
vi.mock('../delivery.execution-service.js', () => ({
  hasBriefAttemptInRun: vi.fn(),
  hasBriefAttemptByOtherExecution: vi.fn(),
  hasLiveProcess: vi.fn(),
  retrieveExecution: vi.fn(),
  retrieveCheck: vi.fn(),
}))
vi.mock('../../harness-sessions/index.js', () => ({ retrieveSession: vi.fn() }))
vi.mock('../../issues/index.js', () => ({ retrieve: vi.fn() }))
vi.mock('../../projects/index.js', () => ({ retrieve: vi.fn() }))
vi.mock('../../run-tasks/index.js', () => ({ listRunTasks: vi.fn() }))
vi.mock('../delivery.plan-service.js', () => ({
  phaseIsInProject: vi.fn(),
  retrieveBrief: vi.fn(),
  retrieveStep: vi.fn(),
}))
vi.mock('../delivery.report-service.js', () => ({
  listReportsByExecution: vi.fn(),
  retrieveExecutionReport: vi.fn(),
}))
vi.mock('../delivery.access-service.js', () => ({
  retrieveAccessRequest: vi.fn(),
}))
vi.mock('../delivery.commands-service.js', () => ({
  retrieveDaemonCommand: vi.fn(),
}))
vi.mock('../../software/project-access.js', () => ({
  evaluateLauncherProjectCeiling: ceiling,
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn().mockResolvedValue({ id: 'ten' }),
}))
import { retrieve as retrieveProject } from '../../projects/index.js'
import { authorizeWorkerRequest } from '../delivery.worker-authorization.js'

const grant: DelegationTokenClaims = {
  object: 'projects.delegation-claims',
  executionId: 'worker',
  parentExecutionId: 'parent',
  projectId: 'proj_run',
  runId: 'run',
  issueIds: ['iss_assigned'],
  capabilities: null,
  launchedByUserId: 'usr_launcher',
  expiresAt: 9999999999,
}
function read(route: string, projectId: string, method = 'GET') {
  return {
    organizationId: 'org',
    token: 't',
    method,
    route,
    params: { projectId },
    query: {},
    body: {},
  } as Parameters<typeof authorizeWorkerRequest>[0]
}

beforeEach(() => {
  vi.mocked(retrieveProject).mockImplementation((async (
    _o: string,
    ref: string
  ) => ({ data: { id: ref }, error: null })) as never)
  // The launcher reads the Run project and proj_other, never proj_secret.
  ceiling.mockImplementation(async (_o, _t, projectId: string) => ({
    allowed: projectId !== 'proj_secret',
    error: null,
  }))
})

const REFERENCE_READS = [
  '/projects/:projectId/docs/publications',
  '/projects/:projectId/docs/pages/by-key',
  '/projects/:projectId/docs/search',
  '/projects/:projectId/docs/coverage/contracts',
  '/projects/:projectId/docs/entities/by-key',
  '/projects/:projectId/docs/errors',
  '/projects/:projectId/docs/errors/by-code',
]

describe('cross-project documentation reference reads (Phase 13)', () => {
  it('lets a plain worker read another project the launcher can read', async () => {
    verify.mockResolvedValue({ data: grant, error: null })
    for (const route of REFERENCE_READS)
      expect(await authorizeWorkerRequest(read(route, 'proj_other'))).toBe(true)
  })

  it('refuses a project the launcher cannot read', async () => {
    verify.mockResolvedValue({ data: grant, error: null })
    expect(
      await authorizeWorkerRequest(
        read('/projects/:projectId/docs/entities/by-key', 'proj_secret')
      )
    ).toBe(false)
  })

  it('refuses a worker without a launcher outside its Run project', async () => {
    verify.mockResolvedValue({
      data: { ...grant, launchedByUserId: undefined },
      error: null,
    })
    expect(
      await authorizeWorkerRequest(
        read('/projects/:projectId/docs/errors', 'proj_other')
      )
    ).toBe(false)
    expect(
      await authorizeWorkerRequest(
        read('/projects/:projectId/docs/errors', 'proj_run')
      )
    ).toBe(true)
  })

  it('refuses without documentation.read', async () => {
    verify.mockResolvedValue({
      data: { ...grant, capabilities: ['issue.read'] },
      error: null,
    })
    expect(
      await authorizeWorkerRequest(
        read('/projects/:projectId/docs/entities/by-key', 'proj_other')
      )
    ).toBe(false)
  })

  it('keeps checks, gaps and policy reads on the Run project', async () => {
    verify.mockResolvedValue({ data: grant, error: null })
    expect(
      await authorizeWorkerRequest(
        read('/projects/:projectId/docs/check', 'proj_other', 'POST')
      )
    ).toBe(false)
    expect(
      await authorizeWorkerRequest(
        read('/projects/:projectId/docs/gaps', 'proj_other')
      )
    ).toBe(false)
    expect(
      await authorizeWorkerRequest(
        read('/projects/:projectId/docs/gaps', 'proj_run')
      )
    ).toBe(true)
  })
})
