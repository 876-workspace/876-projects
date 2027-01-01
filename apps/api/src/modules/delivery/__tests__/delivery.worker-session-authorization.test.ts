import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DelegationTokenClaims } from '@876/projects/contracts'

const verify = vi.hoisted(() => vi.fn())
const readExecution = vi.hoisted(() => vi.fn())
vi.mock('../delivery.delegation-service.js', () => ({
  verifyDelegationToken: verify,
}))
vi.mock('../delivery.execution-service.js', () => ({
  hasBriefAttemptInRun: vi.fn(),
  hasBriefAttemptByOtherExecution: vi.fn(),
  hasLiveProcess: vi.fn(),
  retrieveExecution: readExecution,
  retrieveExecutionPlace: async (...args: unknown[]) => {
    const found = await readExecution(...args)
    return found.error ? null : found.data
  },
  retrieveCheck: vi.fn(),
  listRunAssignedIssueIds: vi.fn(),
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
  retrieveExecutionReport: vi.fn(),
}))
vi.mock('../delivery.access-service.js', () => ({
  retrieveAccessRequest: vi.fn(),
}))
const retrieveDaemonCommandMock = vi.hoisted(() => vi.fn())
vi.mock('../delivery.commands-service.js', () => ({
  retrieveDaemonCommand: retrieveDaemonCommandMock,
}))
import { retrieve as retrieveIssue } from '../../issues/index.js'
import { retrieve as retrieveProject } from '../../projects/index.js'
import {
  hasBriefAttemptByOtherExecution,
  hasBriefAttemptInRun,
  hasLiveProcess,
  listRunAssignedIssueIds,
  retrieveExecution,
} from '../delivery.execution-service.js'
import { phaseIsInProject, retrieveBrief } from '../delivery.plan-service.js'
import { authorizeWorkerRequest } from '../delivery.worker-authorization.js'
import { retrieveExecutionReport } from '../delivery.report-service.js'
import { listRunTasks } from '../../run-tasks/index.js'
import { retrieveAccessRequest } from '../delivery.access-service.js'

const grant: DelegationTokenClaims = {
  object: 'projects.delegation-claims',
  executionId: 'worker',
  parentExecutionId: 'parent',
  projectId: 'project',
  runId: 'run',
  issueIds: ['issue'],
  capabilities: null,
  expiresAt: 9999999999,
}
beforeEach(() => {
  verify.mockResolvedValue({ data: grant, error: null })
  vi.mocked(hasBriefAttemptInRun).mockResolvedValue(false)
  vi.mocked(hasBriefAttemptByOtherExecution).mockResolvedValue(false)
  vi.mocked(retrieveExecution).mockResolvedValue({
    data: null,
    error: { code: 'projects/execution-not-found', message: 'Not found' },
  } as never)
  vi.mocked(listRunAssignedIssueIds).mockResolvedValue({
    data: [],
    error: null,
  } as never)
  vi.mocked(retrieveProject).mockResolvedValue({
    data: null,
    error: { code: 'projects/project-not-found', message: 'Not found' },
  } as never)
})

describe('delegated hook session authority', () => {
  it.each(['acquire', 'renew', 'release'])(
    'allows lock %s only for the delegated execution with write authority',
    async (action) => {
      const input = {
        organizationId: 'org',
        token: 'scoped',
        method: 'POST',
        route: `/delivery/operation-locks/${action}`,
        params: {},
        body: { holderExecutionId: 'worker' },
      }
      expect(await authorizeWorkerRequest(input)).toBe(true)
      expect(
        await authorizeWorkerRequest({
          ...input,
          body: { holderExecutionId: 'parent' },
        })
      ).toBe(false)
      verify.mockResolvedValueOnce({
        data: { ...grant, capabilities: ['execution.self.read'] },
        error: null,
      })
      expect(await authorizeWorkerRequest(input)).toBe(false)
      expect(await authorizeWorkerRequest({ ...input, method: 'GET' })).toBe(
        false
      )
    }
  )
  it('allows only an orchestrator with delegation authority to read routing policy', async () => {
    const input = {
      organizationId: 'org',
      token: 'scoped',
      method: 'GET',
      route: '/agent-routing',
      params: {},
      body: {},
    }
    verify.mockResolvedValue({
      data: {
        ...grant,
        scopeRole: 'orchestrator',
        capabilities: ['projects.read', 'execution.delegate'],
      },
      error: null,
    })
    expect(await authorizeWorkerRequest(input)).toBe(true)
    verify.mockResolvedValue({
      data: {
        ...grant,
        scopeRole: 'worker',
        capabilities: ['projects.read', 'execution.delegate'],
      },
      error: null,
    })
    expect(await authorizeWorkerRequest(input)).toBe(false)
    expect(await authorizeWorkerRequest({ ...input, method: 'PUT' })).toBe(
      false
    )
  })
  it('allows a draft guidance proposal only with the guidance.propose capability', async () => {
    const input = {
      organizationId: 'org',
      token: 'scoped',
      method: 'POST',
      route: '/guidance/:guidanceId/proposals',
      params: { guidanceId: 'gdnc_1' },
      body: { body: '# Rule' },
    }
    verify.mockResolvedValueOnce({
      data: { ...grant, capabilities: ['guidance.propose'] },
      error: null,
    })
    expect(await authorizeWorkerRequest(input)).toBe(true)
    verify.mockResolvedValueOnce({
      data: { ...grant, capabilities: ['projects.read'] },
      error: null,
    })
    expect(await authorizeWorkerRequest(input)).toBe(false)
    verify.mockResolvedValueOnce({
      data: { ...grant, capabilities: ['guidance.propose'] },
      error: null,
    })
    expect(
      await authorizeWorkerRequest({
        ...input,
        route: '/guidance/:guidanceId/promote',
      })
    ).toBe(false)
  })
  it('requires the parent capability and project for capability grants', async () => {
    const request = {
      executionId: 'child',
      parentExecutionId: 'worker',
      issueId: 'issue',
      capability: 'run.read',
      access: 'capability',
    }
    vi.mocked(retrieveAccessRequest).mockResolvedValue({
      data: request,
      error: null,
    } as never)
    vi.mocked(retrieveIssue).mockImplementation(
      async (_org, ref) =>
        ({
          data: { id: ref, projectId: 'project', parentIssueId: null },
          error: null,
        }) as never
    )
    const input = {
      organizationId: 'org',
      token: 'scoped',
      method: 'POST',
      route: '/delivery/access-requests/:requestId/decision',
      params: { requestId: 'request' },
      body: { parentExecutionId: 'worker', approve: true },
    }
    verify.mockResolvedValue({
      data: {
        ...grant,
        scopeRole: 'orchestrator',
        capabilities: ['execution.delegate', 'run.read'],
      },
      error: null,
    })
    expect(await authorizeWorkerRequest(input)).toBe(true)
    verify.mockResolvedValue({
      data: {
        ...grant,
        scopeRole: 'orchestrator',
        capabilities: ['projects.read'],
      },
      error: null,
    })
    expect(await authorizeWorkerRequest(input)).toBe(false)
    verify.mockResolvedValue({
      data: {
        ...grant,
        scopeRole: 'orchestrator',
        capabilities: ['execution.delegate', 'run.read'],
      },
      error: null,
    })
    vi.mocked(retrieveAccessRequest).mockResolvedValue({
      data: { ...request, issueId: 'outside' },
      error: null,
    } as never)
    vi.mocked(retrieveIssue).mockResolvedValue({
      data: { id: 'outside', projectId: 'foreign' },
      error: null,
    } as never)
    expect(await authorizeWorkerRequest(input)).toBe(false)
  })
  it('requires a parent to have the requested scope before granting access', async () => {
    verify.mockResolvedValue({
      data: { ...grant, scopeRole: 'orchestrator' },
      error: null,
    })
    vi.mocked(listRunAssignedIssueIds).mockResolvedValue({
      data: [],
      error: null,
    } as never)
    vi.mocked(retrieveIssue).mockImplementation(
      async (_org, ref) =>
        ({
          data: {
            id: ref,
            projectId: ref === 'outside' ? 'foreign' : 'project',
            parentIssueId: ref === 'child' ? 'issue' : null,
          },
          error: null,
        }) as never
    )
    vi.mocked(retrieveAccessRequest).mockResolvedValue({
      data: {
        executionId: 'other-worker',
        parentExecutionId: 'worker',
        issueId: 'child',
        capability: 'issue.comment.write',
        access: 'write',
      },
      error: null,
    } as never)
    const input = {
      organizationId: 'org',
      token: 'scoped',
      method: 'POST',
      route: '/delivery/access-requests/:requestId/decision',
      params: { requestId: 'request' },
      body: { parentExecutionId: 'worker', approve: true },
    }
    expect(await authorizeWorkerRequest(input)).toBe(true)
    vi.mocked(retrieveAccessRequest).mockResolvedValue({
      data: {
        executionId: 'other-worker',
        parentExecutionId: 'worker',
        issueId: 'outside',
        capability: 'issue.comment.write',
        access: 'write',
      },
      error: null,
    } as never)
    expect(await authorizeWorkerRequest(input)).toBe(false)
    expect(
      await authorizeWorkerRequest({
        ...input,
        body: { parentExecutionId: 'worker', approve: false },
      })
    ).toBe(true)
  })
  it('reads all Issues in its project without an access request', async () => {
    verify.mockResolvedValue({
      data: { ...grant, readIssueIds: ['listed'] },
      error: null,
    })
    vi.mocked(retrieveIssue).mockImplementation(
      async (_org, ref) =>
        ({
          data: { id: ref, projectId: 'project', parentIssueId: null },
          error: null,
        }) as never
    )
    const read = (issueRef: string, method = 'GET') =>
      authorizeWorkerRequest({
        organizationId: 'org',
        token: 'scoped',
        method,
        route: '/issues/:issueRef',
        params: { issueRef },
        body: {},
      })
    expect(await read('listed')).toBe(true)
    expect(await read('outside')).toBe(true)
    // The read list never allows a change.
    expect(await read('listed', 'PATCH')).toBe(false)
  })
  it('allows only the explicitly granted operation on the exact extra issue', async () => {
    verify.mockResolvedValue({
      data: {
        ...grant,
        readIssueIds: ['extra'],
        extraIssueGrants: [
          { issueId: 'extra', capability: 'issue.comment.write' },
        ],
      },
      error: null,
    })
    vi.mocked(retrieveIssue).mockImplementation(
      async (_org, ref) =>
        ({
          data: {
            id: ref,
            projectId: 'project',
            parentIssueId: ref === 'descendant' ? 'extra' : null,
          },
          error: null,
        }) as never
    )
    vi.mocked(listRunAssignedIssueIds).mockResolvedValue({
      data: [],
      error: null,
    } as never)
    const input = {
      organizationId: 'org',
      token: 'scoped',
      method: 'POST',
      route: '/issues/:issueRef/comments',
      params: { issueRef: 'extra' },
      body: {},
    }
    expect(await authorizeWorkerRequest(input)).toBe(true)
    expect(
      await authorizeWorkerRequest({
        ...input,
        params: { issueRef: 'descendant' },
      })
    ).toBe(false)
    expect(
      await authorizeWorkerRequest({
        ...input,
        method: 'PATCH',
        route: '/issues/:issueRef',
        body: { status: 'in_progress' },
      })
    ).toBe(false)
  })
  it('only reads tasks listed in the delegated Run', async () => {
    verify.mockResolvedValue({
      data: { ...grant },
      error: null,
    })
    vi.mocked(listRunTasks).mockResolvedValue({
      data: [{ id: 'own' }],
      error: null,
    } as never)
    const input = {
      organizationId: 'org',
      token: 'scoped',
      method: 'GET',
      route: '/delivery/tasks/:taskId',
      params: { taskId: 'own' },
      body: {},
    }
    expect(await authorizeWorkerRequest(input)).toBe(true)
    expect(
      await authorizeWorkerRequest({ ...input, params: { taskId: 'foreign' } })
    ).toBe(false)
  })
  it('clamps child credentials to the actual caller grant', async () => {
    verify.mockResolvedValue({
      data: {
        ...grant,
        scopeRole: 'orchestrator',
        capabilities: ['execution.delegate', 'projects.read'],
      },
      error: null,
    })
    vi.mocked(retrieveIssue).mockResolvedValue({
      data: { id: 'issue', projectId: 'project', parentIssueId: null },
      error: null,
    } as never)
    vi.mocked(retrieveExecution).mockResolvedValue({
      data: {
        runId: 'run',
        parentExecutionId: 'worker',
        assignedIssueId: 'issue',
        role: 'implementer',
      },
      error: null,
    } as never)
    const input = {
      organizationId: 'org',
      token: 'scoped',
      method: 'POST',
      route: '/delivery/executions/:executionId/delegation-tokens',
      params: { executionId: 'child' },
      body: {
        createdByExecutionId: 'worker',
        capabilities: null as string[] | null,
      },
    }
    expect(await authorizeWorkerRequest(input)).toBe(true)
    expect(input.body.capabilities).toEqual([
      'projects.read',
      'execution.delegate',
    ])
    expect(
      await authorizeWorkerRequest({
        ...input,
        body: {
          createdByExecutionId: 'worker',
          capabilities: ['issue.comment.write'],
        },
      })
    ).toBe(false)
  })
  it('allows an orchestrator to write inside its project only', async () => {
    verify.mockResolvedValue({
      data: { ...grant, scopeRole: 'orchestrator' },
      error: null,
    })
    const issues: Record<
      string,
      { id: string; projectId: string; parentIssueId: string | null }
    > = {
      issue: { id: 'issue', projectId: 'project', parentIssueId: null },
      child: { id: 'child', projectId: 'project', parentIssueId: 'issue' },
      outsider: { id: 'outsider', projectId: 'project', parentIssueId: null },
      foreign: { id: 'foreign', projectId: 'foreign', parentIssueId: 'issue' },
    }
    vi.mocked(retrieveIssue).mockImplementation(
      async (_org, ref) => ({ data: issues[ref], error: null }) as never
    )
    const input = {
      organizationId: 'org',
      token: 'scoped',
      method: 'PATCH',
      route: '/issues/:issueRef',
      params: { issueRef: 'child' },
      body: { status: 'done' },
    }
    expect(await authorizeWorkerRequest(input)).toBe(true)
    expect(
      await authorizeWorkerRequest({
        ...input,
        params: { issueRef: 'outsider' },
      })
    ).toBe(true)
    expect(
      await authorizeWorkerRequest({
        ...input,
        params: { issueRef: 'foreign' },
      })
    ).toBe(false)
    expect(
      await authorizeWorkerRequest({
        ...input,
        body: { status: 'done', parentIssueId: 'outsider' },
      })
    ).toBe(false)
    expect(
      await authorizeWorkerRequest({
        ...input,
        method: 'POST',
        route: '/issues/:issueRef/sub-issues',
        body: { titles: ['Child'] },
      })
    ).toBe(true)
  })
  it('requires a matching Run for versioned report reads', async () => {
    verify.mockResolvedValue({
      data: { ...grant },
      error: null,
    })
    const input = {
      organizationId: 'org',
      token: 'scoped',
      method: 'GET',
      route: '/delivery/reports',
      params: {},
      body: {},
    }
    expect(
      await authorizeWorkerRequest({ ...input, query: { runId: 'run' } })
    ).toBe(true)
    expect(
      await authorizeWorkerRequest({ ...input, query: { runId: 'other' } })
    ).toBe(false)
    expect(await authorizeWorkerRequest(input)).toBe(false)
    vi.mocked(retrieveExecutionReport).mockResolvedValue({
      data: { executionId: 'peer' },
      error: null,
    } as never)
    vi.mocked(retrieveExecution).mockResolvedValue({
      data: { runId: 'run' },
      error: null,
    } as never)
    expect(
      await authorizeWorkerRequest({
        ...input,
        route: '/delivery/reports/:reportId',
        params: { reportId: 'report' },
      })
    ).toBe(true)
    vi.mocked(retrieveExecution).mockResolvedValue({
      data: { runId: 'other' },
      error: null,
    } as never)
    expect(
      await authorizeWorkerRequest({
        ...input,
        route: '/delivery/reports/:reportId',
        params: { reportId: 'report' },
      })
    ).toBe(false)
  })
  it('reads project Issues while restricting Execution reads to the Run', async () => {
    verify.mockResolvedValue({
      data: { ...grant },
      error: null,
    })
    vi.mocked(listRunAssignedIssueIds).mockResolvedValue({
      data: ['second'],
      error: null,
    } as never)
    const issues: Record<
      string,
      { id: string; projectId: string; parentIssueId: string | null }
    > = {
      issue: { id: 'issue', projectId: 'project', parentIssueId: null },
      second: { id: 'second', projectId: 'project', parentIssueId: null },
      child: { id: 'child', projectId: 'project', parentIssueId: 'second' },
      other: { id: 'other', projectId: 'project', parentIssueId: null },
      foreign: { id: 'foreign', projectId: 'foreign', parentIssueId: 'second' },
    }
    vi.mocked(retrieveIssue).mockImplementation(
      async (_org, ref) => ({ data: issues[ref], error: null }) as never
    )
    for (const [ref, allowed] of [
      ['second', true],
      ['child', true],
      ['other', true],
      ['foreign', false],
    ] as const) {
      expect(
        await authorizeWorkerRequest({
          organizationId: 'org',
          token: 'scoped',
          method: 'GET',
          route: '/issues/:issueRef',
          params: { issueRef: ref },
          body: {},
        })
      ).toBe(allowed)
    }
    vi.mocked(retrieveExecution).mockImplementation(
      async (_org, id) =>
        ({
          data: { runId: id === 'peer' ? 'run' : 'other-run' },
          error: null,
        }) as never
    )
    for (const [id, allowed] of [
      ['peer', true],
      ['foreign', false],
    ] as const) {
      expect(
        await authorizeWorkerRequest({
          organizationId: 'org',
          token: 'scoped',
          method: 'GET',
          route: '/delivery/executions/:executionId/reports',
          params: { executionId: id },
          body: {},
        })
      ).toBe(allowed)
    }
  })
  it.each([
    '/delivery/runs/:runId/workflow',
    '/delivery/reports/:reportId/promote',
  ])('denies operator mutation %s for scoped delegates', async (route) => {
    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'scoped',
        method: 'POST',
        route,
        params: { runId: 'run', reportId: 'report' },
        body: {},
      })
    ).toBe(false)
  })
  it.each([
    ['GET', '/delivery/agent-sessions/:sessionId', 'execution.self.read'],
    [
      'POST',
      '/delivery/agent-sessions/:sessionId/update',
      'execution.self.write',
    ],
    ['POST', '/delivery/agent-sessions/:sessionId/end', 'execution.self.write'],
  ])('allows only its own %s %s with %s', async (method, route, capability) => {
    const input = {
      organizationId: 'org',
      token: 'scoped',
      method,
      route,
      params: { sessionId: 'worker' },
      body: {},
    }
    expect(await authorizeWorkerRequest(input)).toBe(true)
    expect(
      await authorizeWorkerRequest({
        ...input,
        params: { sessionId: 'parent' },
      })
    ).toBe(false)
    verify.mockResolvedValue({
      data: { ...grant, capabilities: [] },
      error: null,
    })
    expect(await authorizeWorkerRequest(input)).toBe(false)
    verify.mockResolvedValue({
      data: { ...grant, capabilities: [capability] },
      error: null,
    })
    expect(await authorizeWorkerRequest(input)).toBe(true)
    verify.mockResolvedValue({ data: null, error: { code: 'revoked' } })
    expect(await authorizeWorkerRequest(input)).toBe(false)
  })

  it.each([
    '/delivery/agent-sessions/:sessionId/update',
    '/delivery/agent-sessions/:sessionId/end',
  ])(
    'lets a parent %s its own direct child once no child process runs (PROJ-218)',
    async (route) => {
      const input = {
        organizationId: 'org',
        token: 'scoped',
        method: 'POST',
        route,
        params: { sessionId: 'sub-agent' },
        body: {},
      }
      const child = (data: Record<string, unknown>) =>
        vi.mocked(retrieveExecution).mockResolvedValue({
          data: {
            id: 'sub-agent',
            runId: 'run',
            parentExecutionId: 'worker',
            ...data,
          },
          error: null,
        } as never)
      // An in-process sub-agent: no process of its own.
      child({})
      vi.mocked(hasLiveProcess).mockResolvedValue(false)
      expect(await authorizeWorkerRequest(input)).toBe(true)
      expect(hasLiveProcess).toHaveBeenCalledWith('org', 'sub-agent')
      // A child whose own process still runs ends itself.
      vi.mocked(hasLiveProcess).mockResolvedValue(true)
      expect(await authorizeWorkerRequest(input)).toBe(false)
      vi.mocked(hasLiveProcess).mockResolvedValue(false)
      // Grandchildren, siblings and other Runs stay out of reach.
      child({ parentExecutionId: 'other' })
      expect(await authorizeWorkerRequest(input)).toBe(false)
      child({ runId: 'other-run' })
      expect(await authorizeWorkerRequest(input)).toBe(false)
      child({})
      verify.mockResolvedValue({
        data: { ...grant, capabilities: ['execution.self.read'] },
        error: null,
      })
      expect(await authorizeWorkerRequest(input)).toBe(false)
    }
  )

  it.each(['GET', 'POST'])(
    'keeps %s root session collection denied',
    async (method) => {
      expect(
        await authorizeWorkerRequest({
          organizationId: 'org',
          token: 'scoped',
          method,
          route: '/delivery/agent-sessions',
          params: {},
          body: { parentSessionId: 'worker' },
        })
      ).toBe(false)
    }
  )
  it.each([
    ['GET', 'issue.read'],
    ['POST', 'issue.comment.write'],
  ])(
    'authorizes %s comments within the capability scope for %s',
    async (method, capability) => {
      const input = {
        organizationId: 'org',
        token: 'scoped',
        method,
        route: '/issues/:issueRef/comments',
        params: { issueRef: 'PROJ-1' },
        body: {},
      }
      vi.mocked(retrieveIssue).mockResolvedValue({
        data: { id: 'issue', projectId: 'project', parentIssueId: null },
        error: null,
      } as never)
      expect(await authorizeWorkerRequest(input)).toBe(true)
      vi.mocked(retrieveIssue).mockImplementation(
        async (_org, ref) =>
          ({
            data: {
              id: ref === 'issue' ? 'issue' : 'other',
              projectId: 'project',
              parentIssueId: null,
            },
            error: null,
          }) as never
      )
      expect(await authorizeWorkerRequest(input)).toBe(method === 'GET')
      vi.mocked(retrieveIssue).mockResolvedValue({
        data: { id: 'issue', projectId: 'project', parentIssueId: null },
        error: null,
      } as never)
      verify.mockResolvedValue({
        data: { ...grant, capabilities: [] },
        error: null,
      })
      expect(await authorizeWorkerRequest(input)).toBe(false)
      verify.mockResolvedValue({
        data: { ...grant, capabilities: [capability] },
        error: null,
      })
      expect(await authorizeWorkerRequest(input)).toBe(true)
    }
  )

  it('reads project Issues and their comments without granting writes', async () => {
    const issues: Record<
      string,
      { id: string; projectId: string; parentIssueId: string | null }
    > = {
      issue: { id: 'issue', projectId: 'project', parentIssueId: 'parent' },
      sibling: { id: 'sibling', projectId: 'project', parentIssueId: 'parent' },
      parent: { id: 'parent', projectId: 'project', parentIssueId: 'root' },
      root: { id: 'root', projectId: 'project', parentIssueId: null },
      unrelated: { id: 'unrelated', projectId: 'project', parentIssueId: null },
      foreign: { id: 'foreign', projectId: 'other', parentIssueId: 'parent' },
    }
    vi.mocked(retrieveIssue).mockImplementation(
      async (_org, ref) => ({ data: issues[ref], error: null }) as never
    )
    for (const ref of [
      'issue',
      'sibling',
      'parent',
      'root',
      'unrelated',
      'foreign',
    ]) {
      for (const route of ['/issues/:issueRef', '/issues/:issueRef/comments']) {
        const input = {
          organizationId: 'org',
          token: 'scoped',
          method: 'GET',
          route,
          params: { issueRef: ref },
          body: {},
        }
        expect(await authorizeWorkerRequest(input)).toBe(ref !== 'foreign')
        if (route.endsWith('/comments'))
          expect(
            await authorizeWorkerRequest({ ...input, method: 'POST' })
          ).toBe(ref === 'issue')
      }
    }
  })

  it('permits only assigned issue progress transitions', async () => {
    vi.mocked(retrieveIssue).mockImplementation(
      async (_org, ref) =>
        ({
          data: { id: ref, projectId: 'project', parentIssueId: null },
          error: null,
        }) as never
    )
    const input = {
      organizationId: 'org',
      token: 'scoped',
      method: 'PATCH',
      route: '/issues/:issueRef',
      params: { issueRef: 'issue' },
      body: { status: 'in_progress' },
    }
    expect(await authorizeWorkerRequest(input)).toBe(true)
    expect(
      await authorizeWorkerRequest({
        ...input,
        body: { status: 'in_review', expectedRevision: 1 },
      })
    ).toBe(true)
    expect(
      await authorizeWorkerRequest({ ...input, body: { status: 'done' } })
    ).toBe(false)
    expect(
      await authorizeWorkerRequest({
        ...input,
        body: { status: 'in_review', title: 'changed' },
      })
    ).toBe(false)
    expect(
      await authorizeWorkerRequest({ ...input, params: { issueRef: 'parent' } })
    ).toBe(false)
    expect(
      await authorizeWorkerRequest({
        ...input,
        params: { issueRef: 'sibling' },
      })
    ).toBe(false)
  })
  it('permits an explicitly granted issue transition only for that issue', async () => {
    verify.mockResolvedValue({
      data: {
        ...grant,
        extraIssueGrants: [
          { issueId: 'extra', capability: 'issue.transition' },
        ],
      },
      error: null,
    })
    vi.mocked(retrieveIssue).mockImplementation(
      async (_org, ref) =>
        ({
          data: { id: ref, projectId: 'project', parentIssueId: null },
          error: null,
        }) as never
    )
    const input = {
      organizationId: 'org',
      token: 'scoped',
      method: 'PATCH',
      route: '/issues/:issueRef',
      params: { issueRef: 'extra' },
      body: { status: 'done' },
    }
    expect(await authorizeWorkerRequest(input)).toBe(true)
    expect(
      await authorizeWorkerRequest({ ...input, params: { issueRef: 'issue' } })
    ).toBe(false)
  })

  it('allows recipe assembly only for the calling parent', async () => {
    const input = {
      organizationId: 'org',
      token: 'pjdt_test',
      method: 'POST',
      route: '/delivery/executions/:executionId/launch-recipes',
      params: { executionId: 'worker' },
      body: { executionId: 'exec_recipe' },
    }
    verify.mockResolvedValueOnce({
      data: { ...grant, scopeRole: 'orchestrator' },
      error: null,
    })
    expect(await authorizeWorkerRequest(input)).toBe(true)
    verify.mockResolvedValueOnce({
      data: { ...grant, scopeRole: 'orchestrator' },
      error: null,
    })
    expect(
      await authorizeWorkerRequest({
        ...input,
        params: { executionId: 'another_parent' },
      })
    ).toBe(false)
  })

  it('authorizes POST /delivery/delegations and GET /delivery/executions/:executionId/delegations for the parent execution', async () => {
    verify.mockResolvedValueOnce({
      data: {
        ...grant,
        scopeRole: 'orchestrator',
      },
      error: null,
    })
    const postAllowed = await authorizeWorkerRequest({
      organizationId: 'org',
      token: 'pjdt_test',
      method: 'POST',
      route: '/delivery/delegations',
      params: {},
      body: { parentExecutionId: 'worker', task: 'Implement something' },
    })
    expect(postAllowed).toBe(true)

    verify.mockResolvedValueOnce({
      data: {
        ...grant,
        scopeRole: 'orchestrator',
      },
      error: null,
    })
    const postRejectedOtherParent = await authorizeWorkerRequest({
      organizationId: 'org',
      token: 'pjdt_test',
      method: 'POST',
      route: '/delivery/delegations',
      params: {},
      body: { parentExecutionId: 'other_worker', task: 'Implement something' },
    })
    expect(postRejectedOtherParent).toBe(false)

    verify.mockResolvedValueOnce({
      data: {
        ...grant,
        scopeRole: 'orchestrator',
      },
      error: null,
    })
    const getAllowed = await authorizeWorkerRequest({
      organizationId: 'org',
      token: 'pjdt_test',
      method: 'GET',
      route: '/delivery/executions/:executionId/delegations',
      params: { executionId: 'worker' },
      body: {},
    })
    expect(getAllowed).toBe(true)

    verify.mockResolvedValueOnce({
      data: {
        ...grant,
        scopeRole: 'orchestrator',
      },
      error: null,
    })
    const getRejectedOther = await authorizeWorkerRequest({
      organizationId: 'org',
      token: 'pjdt_test',
      method: 'GET',
      route: '/delivery/executions/:executionId/delegations',
      params: { executionId: 'other_worker' },
      body: {},
    })
    expect(getRejectedOther).toBe(false)
  })

  it('authorizes fleet reads and route health writes for scoped tokens', async () => {
    verify.mockResolvedValueOnce({
      data: {
        ...grant,
        scopeRole: 'orchestrator',
      },
      error: null,
    })
    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_test',
        method: 'GET',
        route: '/delivery/fleet',
        params: {},
        body: {},
      })
    ).toBe(true)

    verify.mockResolvedValueOnce({
      data: {
        ...grant,
        scopeRole: 'orchestrator',
      },
      error: null,
    })
    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_test',
        method: 'POST',
        route: '/delivery/route-health',
        params: {},
        body: {
          harnessKey: 'codex',
          status: 'suspended',
          reason: 'quota',
          observedByExecutionId: 'worker',
        },
      })
    ).toBe(true)

    verify.mockResolvedValueOnce({
      data: {
        ...grant,
        scopeRole: 'orchestrator',
      },
      error: null,
    })
    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_test',
        method: 'POST',
        route: '/delivery/route-health',
        params: {},
        body: {
          harnessKey: 'codex',
          status: 'suspended',
          reason: 'quota',
          observedByExecutionId: 'other_worker',
        },
      })
    ).toBe(false)
  })

  it('allows workers to submit and poll their own remote heavy jobs while blocking daemon polling, acks, and results', async () => {
    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_test',
        method: 'POST',
        route: '/delivery/daemon/commands',
        params: {},
        body: {
          kind: 'heavy_job',
          machine: 'hz-1',
          requestedByExecutionId: 'worker',
        },
      })
    ).toBe(true)

    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_test',
        method: 'POST',
        route: '/delivery/daemon/commands',
        params: {},
        body: {
          kind: 'heavy_job',
          machine: 'hz-1',
          requestedByExecutionId: 'other_worker',
        },
      })
    ).toBe(false)

    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_test',
        method: 'POST',
        route: '/delivery/daemon/commands',
        params: {},
        body: {
          kind: 'resume',
          machine: 'hz-1',
          requestedByExecutionId: 'worker',
        },
      })
    ).toBe(false)

    retrieveDaemonCommandMock.mockResolvedValueOnce({
      data: { requestedByExecutionId: 'worker' },
      error: null,
    })
    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_test',
        method: 'GET',
        route: '/delivery/daemon/commands/:commandId',
        params: { commandId: 'dcmd_1' },
        body: {},
      })
    ).toBe(true)

    retrieveDaemonCommandMock.mockResolvedValueOnce({
      data: { requestedByExecutionId: 'other_worker' },
      error: null,
    })
    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_test',
        method: 'GET',
        route: '/delivery/daemon/commands/:commandId',
        params: { commandId: 'dcmd_1' },
        body: {},
      })
    ).toBe(false)

    for (const denied of [
      {
        method: 'GET',
        route: '/delivery/daemon/commands',
        params: {},
        body: {},
      },
      {
        method: 'POST',
        route: '/delivery/daemon/commands/:commandId/ack',
        params: { commandId: 'dcmd_1' },
        body: {},
      },
      {
        method: 'POST',
        route: '/delivery/daemon/commands/:commandId/result',
        params: { commandId: 'dcmd_1' },
        body: { status: 'succeeded', exitCode: 0 },
      },
    ]) {
      expect(
        await authorizeWorkerRequest({
          organizationId: 'org',
          token: 'pjdt_test',
          ...denied,
        })
      ).toBe(false)
    }
  })

  it('lets a worker start only its own queued session, with no more rights than it holds', async () => {
    verify.mockResolvedValue({
      data: {
        ...grant,
        capabilities: ['execution.delegate', 'issue.write', 'run.read'],
      },
      error: null,
    })
    const start = (
      child: Record<string, unknown>,
      body: Record<string, unknown> = {}
    ) => {
      vi.mocked(retrieveExecution).mockResolvedValue({
        data: {
          id: 'child',
          role: 'implementer',
          status: 'queued',
          assignedIssueId: 'issue',
          parentExecutionId: 'worker',
          launchedByExecutionId: null,
          ...child,
        },
        error: null,
      } as never)
      return authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_test',
        method: 'POST',
        route: '/delivery/daemon/commands',
        params: {},
        body: {
          kind: 'delegate_start',
          machine: 'hz-1',
          requestedByExecutionId: 'worker',
          executionId: 'child',
          ...body,
        },
      })
    }

    expect(await start({})).toBe(true)
    expect(
      await start({
        parentExecutionId: 'somebody',
        launchedByExecutionId: 'worker',
      })
    ).toBe(true)
    expect(await start({}, { capabilities: ['run.read'] })).toBe(true)

    expect(await start({ parentExecutionId: 'somebody' })).toBe(false)
    expect(await start({ status: 'running' })).toBe(false)
    expect(await start({ role: 'orchestrator' })).toBe(false)
    expect(await start({}, { capabilities: ['access.decide'] })).toBe(false)
    expect(await start({}, { grants: ['access.decide'] })).toBe(false)
  })

  it('authorizes self threadRef/runRef attachment on runtime-update while rejecting authority escalation', async () => {
    verify.mockResolvedValueOnce({
      data: {
        ...grant,
        capabilities: ['execution.self.write'],
      },
      error: null,
    })
    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_test',
        method: 'POST',
        route: '/delivery/executions/:executionId/runtime-update',
        params: { executionId: 'worker' },
        body: {
          provider: 't3',
          harness: 'codex',
          machineId: 'mach_1',
          threadRef: 'thr_123',
          runRef: 'turn_456',
        },
      })
    ).toBe(true)

    verify.mockResolvedValueOnce({
      data: {
        ...grant,
        capabilities: ['execution.self.write'],
      },
      error: null,
    })
    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_test',
        method: 'POST',
        route: '/delivery/executions/:executionId/runtime-update',
        params: { executionId: 'worker' },
        body: {
          authority: 'projects',
          threadRef: 'thr_123',
        },
      })
    ).toBe(false)
  })

  it('allows a worker with a documentation Brief to call docs.write only within its project and path scope', async () => {
    const docGrant: DelegationTokenClaims = {
      ...grant,
      scopeRole: 'worker',
      briefKind: 'documentation',
      briefScopePaths: ['apps/api/src/modules/docs/**'],
      briefForbiddenPaths: ['apps/api/src/modules/docs/secret.ts'],
    }
    verify.mockResolvedValue({ data: docGrant, error: null })

    const writeInput = {
      organizationId: 'org',
      token: 'pjdt_doc',
      method: 'POST',
      route: '/projects/:projectId/docs/units',
      params: { projectId: 'project' },
      body: {
        batchId: 'b1',
        units: [
          {
            unitKey: 'concept:apps/api/docs-guide',
            sources: [{ path: 'apps/api/src/modules/docs/docs.units.ts' }],
          },
        ],
      },
    }
    expect(await authorizeWorkerRequest(writeInput)).toBe(true)
    expect((writeInput.body as Record<string, unknown>).executionId).toBe(
      'worker'
    )

    // Outside scopePaths -> denied.
    expect(
      await authorizeWorkerRequest({
        ...writeInput,
        body: {
          batchId: 'b2',
          units: [
            {
              unitKey: 'concept:apps/api/billing',
              sources: [{ path: 'apps/api/src/modules/billing/invoices.ts' }],
            },
          ],
        },
      })
    ).toBe(false)

    // Inside forbiddenPaths -> denied.
    expect(
      await authorizeWorkerRequest({
        ...writeInput,
        body: {
          batchId: 'b3',
          units: [
            {
              unitKey: 'concept:apps/api/secret',
              sources: [{ path: 'apps/api/src/modules/docs/secret.ts' }],
            },
          ],
        },
      })
    ).toBe(false)

    // Wrong project -> denied.
    vi.mocked(retrieveProject).mockResolvedValueOnce({
      data: { id: 'other-project' },
      error: null,
    } as never)
    expect(
      await authorizeWorkerRequest({
        ...writeInput,
        params: { projectId: 'other-project' },
      })
    ).toBe(false)

    // Matching project key resolves to granted projectId -> allowed.
    vi.mocked(retrieveProject).mockResolvedValueOnce({
      data: { id: 'project' },
      error: null,
    } as never)
    expect(
      await authorizeWorkerRequest({
        ...writeInput,
        params: { projectId: 'PROJ' },
      })
    ).toBe(true)

    // Spoofed executionId -> denied.
    expect(
      await authorizeWorkerRequest({
        ...writeInput,
        body: { ...writeInput.body, executionId: 'other-worker' },
      })
    ).toBe(false)

    // Destructive docs routes remain denied even for a documentation worker.
    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_doc',
        method: 'POST',
        route: '/projects/:projectId/docs/pages/delete',
        params: { projectId: 'project' },
        body: { pageIds: ['dpg_1'] },
      })
    ).toBe(false)

    // Docs reads/checks in the granted project are permitted.
    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_doc',
        method: 'GET',
        route: '/projects/:projectId/docs/gaps',
        params: { projectId: 'project' },
        body: {},
      })
    ).toBe(true)
  })

  it('allows an implementation worker with the default worker capabilities to call docs.write (D09)', async () => {
    const implementationGrant: DelegationTokenClaims = {
      ...grant,
      scopeRole: 'worker',
      briefKind: 'implementation',
      capabilities: null,
    }
    verify.mockResolvedValue({ data: implementationGrant, error: null })
    const writeInput = (path: string, batchId = 'impl-1') => ({
      organizationId: 'org',
      token: 'pjdt_impl',
      method: 'POST',
      route: '/projects/:projectId/docs/units',
      params: { projectId: 'project' },
      body: {
        batchId,
        units: [{ unitKey: 'endpoint:apps/api/users', sources: [{ path }] }],
      } as Record<string, unknown>,
    })

    // No scopePaths: any repository-relative path is accepted.
    const accepted = writeInput('apps/api/src/modules/users/users.routes.ts')
    expect(await authorizeWorkerRequest(accepted)).toBe(true)
    expect(accepted.body.executionId).toBe('worker')

    // Paths normalizeRepositoryPath rejects are refused.
    for (const path of ['/etc/passwd', '../outside.ts', 'a//b.ts'])
      expect(await authorizeWorkerRequest(writeInput(path))).toBe(false)

    // Spoofed executionId is refused.
    const spoofed = writeInput('apps/api/src/index.ts')
    spoofed.body.executionId = 'other-worker'
    expect(await authorizeWorkerRequest(spoofed)).toBe(false)
  })

  it('lets a worker read documentation publications only in its granted project', async () => {
    verify.mockResolvedValue({
      data: { ...grant, scopeRole: 'worker', capabilities: null },
      error: null,
    })
    for (const read of [
      { route: '/projects/:projectId/docs/publications', params: {} },
      {
        route: '/projects/:projectId/docs/publications/:publicationRef',
        params: { publicationRef: 'api-reference' },
      },
    ]) {
      expect(
        await authorizeWorkerRequest({
          organizationId: 'org',
          token: 'pjdt_reader',
          method: 'GET',
          route: read.route,
          params: { projectId: 'project', ...read.params },
          body: {},
        })
      ).toBe(true)
      vi.mocked(retrieveProject).mockResolvedValueOnce({
        data: { id: 'other-project' },
        error: null,
      } as never)
      expect(
        await authorizeWorkerRequest({
          organizationId: 'org',
          token: 'pjdt_reader',
          method: 'GET',
          route: read.route,
          params: { projectId: 'other-project', ...read.params },
          body: {},
        })
      ).toBe(false)
    }
    verify.mockResolvedValue({
      data: { ...grant, scopeRole: 'worker', capabilities: ['issue.read'] },
      error: null,
    })
    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_reader',
        method: 'GET',
        route: '/projects/:projectId/docs/publications',
        params: { projectId: 'project' },
        body: {},
      })
    ).toBe(false)
  })

  it('lets agents read the documentation policy but write it only with documentation.manage', async () => {
    const call = (method: string, route: string) =>
      authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_policy',
        method,
        route,
        params: { projectId: 'project' },
        body: method === 'PUT' ? { enforcement: 'strict' } : {},
      })
    verify.mockResolvedValue({
      data: { ...grant, scopeRole: 'worker', capabilities: null },
      error: null,
    })
    expect(await call('GET', '/projects/:projectId/docs/policy')).toBe(true)
    expect(
      await call('GET', '/projects/:projectId/docs/policy/effective')
    ).toBe(true)
    expect(await call('PUT', '/projects/:projectId/docs/policy')).toBe(false)
    verify.mockResolvedValue({
      data: {
        ...grant,
        scopeRole: 'orchestrator',
        capabilities: ['documentation.read', 'documentation.manage'],
      },
      error: null,
    })
    expect(await call('PUT', '/projects/:projectId/docs/policy')).toBe(true)
    // The organization default is never written by an agent credential.
    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_policy',
        method: 'PUT',
        route: '/docs/policy',
        params: {},
        body: { enforcement: 'strict' },
      })
    ).toBe(false)
  })

  it('lets a worker that may write docs annotate errors for its project only', async () => {
    const call = (projectId: string) =>
      authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_errors',
        method: 'PUT',
        route: '/projects/:projectId/docs/errors/:code',
        params: { projectId, code: 'acme/x' },
        body: {},
      })
    verify.mockResolvedValue({
      data: { ...grant, scopeRole: 'worker', capabilities: null },
      error: null,
    })
    expect(await call('project')).toBe(true)
    expect(await call('other-project')).toBe(false)
    verify.mockResolvedValue({
      data: { ...grant, scopeRole: 'worker', capabilities: ['issue.read'] },
      error: null,
    })
    expect(await call('project')).toBe(false)
  })

  it('lets a worker that may write docs post discovered contracts for its project only', async () => {
    const call = (projectId: string) =>
      authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_contracts',
        method: 'POST',
        route: '/projects/:projectId/docs/contracts',
        params: { projectId },
        body: { commit: 'abc', entities: [] },
      })
    verify.mockResolvedValue({
      data: { ...grant, scopeRole: 'worker', capabilities: null },
      error: null,
    })
    expect(await call('project')).toBe(true)
    expect(await call('other-project')).toBe(false)
    verify.mockResolvedValue({
      data: { ...grant, scopeRole: 'worker', capabilities: ['issue.read'] },
      error: null,
    })
    expect(await call('project')).toBe(false)
  })

  it('enforces scopePaths for an implementation worker that has them', async () => {
    verify.mockResolvedValue({
      data: {
        ...grant,
        scopeRole: 'worker',
        briefKind: 'implementation',
        capabilities: null,
        briefScopePaths: ['apps/api/src/modules/docs/**'],
      },
      error: null,
    })
    const input = (path: string) => ({
      organizationId: 'org',
      token: 'pjdt_impl',
      method: 'POST',
      route: '/projects/:projectId/docs/units',
      params: { projectId: 'project' },
      body: {
        batchId: 'impl-scope',
        units: [{ unitKey: 'concept:apps/api/docs', sources: [{ path }] }],
      },
    })
    expect(
      await authorizeWorkerRequest(
        input('apps/api/src/modules/docs/docs.units.ts')
      )
    ).toBe(true)
    expect(
      await authorizeWorkerRequest(
        input('apps/api/src/modules/billing/invoices.ts')
      )
    ).toBe(false)
  })

  it('refuses docs.write for a worker whose launcher removed documentation.propose', async () => {
    verify.mockResolvedValue({
      data: {
        ...grant,
        scopeRole: 'worker',
        briefKind: 'implementation',
        capabilities: ['documentation.read', 'issue.read'],
      },
      error: null,
    })
    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_impl',
        method: 'POST',
        route: '/projects/:projectId/docs/units',
        params: { projectId: 'project' },
        body: {
          batchId: 'impl-stripped',
          units: [
            {
              unitKey: 'concept:apps/api/docs',
              sources: [{ path: 'apps/api/src/index.ts' }],
            },
          ],
        },
      })
    ).toBe(false)
  })

  it('authorizes Phase 5 blocker resolution, phase-only Brief creation, and Brief executions for granted project only (Items 3 & 6)', async () => {
    const orchGrant = {
      ...grant,
      scopeRole: 'orchestrator' as const,
      capabilities: null,
    }
    verify.mockResolvedValue({ data: orchGrant, error: null })
    vi.mocked(retrieveBrief).mockResolvedValue({
      data: { id: 'impbrf_1', runId: null, phaseId: 'pphase_1' },
      error: null,
    } as never)
    vi.mocked(phaseIsInProject).mockImplementation(
      async (_org, phaseId, projectId) =>
        phaseId === 'pphase_1' && projectId === 'project'
    )

    // Orchestrator can resolve blockers on its project's Brief and phase, and create a phase-only Brief.
    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_orch',
        method: 'POST',
        route: '/delivery/briefs/:briefId/notes/:noteId/resolve',
        params: { briefId: 'impbrf_1', noteId: 'pnote_1' },
        body: {},
      })
    ).toBe(true)
    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_orch',
        method: 'POST',
        route:
          '/projects/:projectId/plans/:planId/phases/:phaseId/notes/:noteId/resolve',
        params: {
          projectId: 'project',
          planId: 'plan_1',
          phaseId: 'pphase_1',
          noteId: 'pnote_1',
        },
        body: {},
      })
    ).toBe(true)
    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_orch',
        method: 'POST',
        route: '/delivery/phases/:phaseId/briefs',
        params: { phaseId: 'pphase_1' },
        body: { executionId: 'worker' },
      })
    ).toBe(true)
    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_orch',
        method: 'GET',
        route: '/delivery/briefs/:briefId/executions',
        params: { briefId: 'impbrf_1' },
        body: {},
      })
    ).toBe(true)

    // Orchestrator with ONLY execution.delegate can resolve both Brief and phase blockers (Nit 3).
    verify.mockResolvedValueOnce({
      data: {
        ...orchGrant,
        capabilities: ['execution.delegate'],
      },
      error: null,
    })
    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_orch_delegate',
        method: 'POST',
        route:
          '/projects/:projectId/plans/:planId/phases/:phaseId/notes/:noteId/resolve',
        params: {
          projectId: 'project',
          planId: 'plan_1',
          phaseId: 'pphase_1',
          noteId: 'pnote_1',
        },
        body: {},
      })
    ).toBe(true)

    // Other-project phase or non-orchestrator worker is denied.
    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_orch',
        method: 'POST',
        route: '/delivery/phases/:phaseId/briefs',
        params: { phaseId: 'pphase_other_project' },
        body: { executionId: 'worker' },
      })
    ).toBe(false)
    vi.mocked(retrieveProject).mockResolvedValueOnce({
      data: { id: 'other_project' },
      error: null,
    } as never)
    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_orch',
        method: 'POST',
        route:
          '/projects/:projectId/plans/:planId/phases/:phaseId/notes/:noteId/resolve',
        params: {
          projectId: 'other_project',
          planId: 'plan_1',
          phaseId: 'pphase_1',
          noteId: 'pnote_1',
        },
        body: {},
      })
    ).toBe(false)

    verify.mockResolvedValue({
      data: { ...grant, scopeRole: 'worker', capabilities: null },
      error: null,
    })
    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_worker',
        method: 'POST',
        route: '/delivery/briefs/:briefId/notes/:noteId/resolve',
        params: { briefId: 'impbrf_1', noteId: 'pnote_1' },
        body: {},
      })
    ).toBe(false)
    expect(
      await authorizeWorkerRequest({
        organizationId: 'org',
        token: 'pjdt_worker',
        method: 'POST',
        route: '/delivery/phases/:phaseId/briefs',
        params: { phaseId: 'pphase_1' },
        body: {},
      })
    ).toBe(false)
  })
})

describe('R3-B1: unattached plain worker without a Brief or phase grant', () => {
  const plainBrief = (runId: string | null) =>
    vi.mocked(retrieveBrief).mockResolvedValue({
      data: { id: 'brief', runId, phaseId: null, key: '01-brief' },
      error: null,
    } as never)
  const unattached = () =>
    vi.mocked(retrieveExecution).mockResolvedValue({
      data: { id: 'worker', runId: 'run', briefId: null },
      error: null,
    } as never)
  const request = (route: string, method: string) => ({
    organizationId: 'org',
    token: 'scoped',
    method,
    route,
    params: { briefId: 'brief' },
    body: {},
  })
  const routes: [string, string][] = [
    ['GET', '/delivery/briefs/:briefId'],
    ['GET', '/delivery/briefs/:briefId/context'],
    ['POST', '/delivery/briefs/:briefId/attempts'],
  ]

  it.each(routes)(
    '%s %s reaches an unattempted Brief of its own Run',
    async (method, route) => {
      unattached()
      plainBrief('run')
      expect(await authorizeWorkerRequest(request(route, method))).toBe(true)
      expect(hasBriefAttemptByOtherExecution).toHaveBeenCalledWith(
        'org',
        'brief',
        'worker'
      )
    }
  )

  it.each(routes)(
    '%s %s never reaches a Brief another worker already attempted',
    async (method, route) => {
      unattached()
      plainBrief('run')
      vi.mocked(hasBriefAttemptByOtherExecution).mockResolvedValue(true)
      // An attempt of the grant's own Run by someone else used to open the Brief.
      vi.mocked(hasBriefAttemptInRun).mockResolvedValue(true)
      expect(await authorizeWorkerRequest(request(route, method))).toBe(false)
    }
  )

  it.each(routes)(
    '%s %s never reaches a Brief of another Run',
    async (method, route) => {
      unattached()
      plainBrief('other-run')
      expect(await authorizeWorkerRequest(request(route, method))).toBe(false)
      plainBrief(null)
      expect(await authorizeWorkerRequest(request(route, method))).toBe(false)
    }
  )
})
