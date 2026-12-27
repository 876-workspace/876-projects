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
import { retrieve as retrieveIssue } from '../../issues/index.js'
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
const granted = [
  'session.start',
  'issue.read',
  'projects.read',
  'issue.update',
  'issue.transition',
  'issue.create',
  'goal.manage',
  'issue.comment.write',
]

function request(over: Record<string, unknown>) {
  return {
    organizationId: 'org',
    token: 't',
    method: 'PATCH',
    route: '/issues/:issueRef',
    params: { issueRef: 'iss_other' },
    body: { status: 'done' },
    ...over,
  } as Parameters<typeof authorizeWorkerRequest>[0]
}

beforeEach(() => {
  vi.mocked(retrieveIssue).mockImplementation((async (
    _o: string,
    ref: string
  ) => ({
    data: {
      id: ref,
      projectId: ref === 'iss_other' ? 'proj_other' : 'proj_run',
      parentIssueId: null,
    },
    error: null,
  })) as never)
  vi.mocked(retrieveProject).mockImplementation((async (
    _o: string,
    ref: string
  ) => ({
    data: { id: ref },
    error: null,
  })) as never)
  // The launcher reaches the Run project and proj_other, never proj_secret.
  ceiling.mockImplementation(async (_o, _t, projectId: string) => ({
    allowed: projectId !== 'proj_secret',
    error: null,
  }))
})

describe('granted capabilities and project scope for headless workers', () => {
  it('lets a worker holding granted capabilities transition and update across projects', async () => {
    verify.mockResolvedValue({
      data: { ...grant, capabilities: granted },
      error: null,
    })
    expect(await authorizeWorkerRequest(request({}))).toBe(true)
    expect(
      await authorizeWorkerRequest(request({ body: { title: 'x' } }))
    ).toBe(true)
  })

  it('refuses beyond the launcher authority', async () => {
    verify.mockResolvedValue({
      data: { ...grant, capabilities: granted },
      error: null,
    })
    vi.mocked(retrieveIssue).mockResolvedValue({
      data: { id: 'iss_secret', projectId: 'proj_secret', parentIssueId: null },
      error: null,
    } as never)
    expect(
      await authorizeWorkerRequest(
        request({ params: { issueRef: 'iss_secret' }, body: { title: 'x' } })
      )
    ).toBe(false)
    expect(
      await authorizeWorkerRequest(
        request({ params: { issueRef: 'iss_secret' } })
      )
    ).toBe(false)
  })

  it('keeps plain workers in the Run project', async () => {
    verify.mockResolvedValue({ data: grant, error: null })
    expect(
      await authorizeWorkerRequest(request({ body: { status: 'in_review' } }))
    ).toBe(false)
    expect(
      await authorizeWorkerRequest(
        request({ method: 'GET', route: '/issues/:issueRef', body: {} })
      )
    ).toBe(false)
  })

  it('does not apply the assigned-issue-only transition rule when issue.transition is granted', async () => {
    verify.mockResolvedValue({
      data: { ...grant, capabilities: [...granted] },
      error: null,
    })
    expect(
      await authorizeWorkerRequest(
        request({
          params: { issueRef: 'iss_unassigned' },
          body: { status: 'done' },
        })
      )
    ).toBe(true)
  })

  it.each([
    ['proj_other', true],
    ['proj_secret', false],
  ])('authorizes an Issue check in %s as a create', async (projectId, can) => {
    verify.mockResolvedValue({
      data: { ...grant, capabilities: granted },
      error: null,
    })
    expect(
      await authorizeWorkerRequest(
        request({
          method: 'POST',
          route: '/issues/check',
          params: {},
          body: { projectId, title: 'n' },
        })
      )
    ).toBe(can)
  })

  it('lets a granted worker create issues and read goals in another reachable project', async () => {
    verify.mockResolvedValue({
      data: { ...grant, capabilities: granted },
      error: null,
    })
    expect(
      await authorizeWorkerRequest(
        request({
          method: 'POST',
          route: '/issues',
          params: {},
          body: { projectId: 'proj_other', title: 'n' },
        })
      )
    ).toBe(true)
    expect(
      await authorizeWorkerRequest(
        request({
          method: 'POST',
          route: '/issues',
          params: {},
          body: { projectId: 'proj_secret', title: 'n' },
        })
      )
    ).toBe(false)
    expect(
      await authorizeWorkerRequest(
        request({
          method: 'GET',
          route: '/goals',
          params: {},
          query: { projectId: 'proj_other' },
          body: {},
        })
      )
    ).toBe(true)
  })
})
