import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DelegationTokenClaims } from '@876/projects/contracts'

const verify = vi.hoisted(() => vi.fn())
vi.mock('../delivery.delegation-service.js', () => ({ verifyDelegationToken: verify }))
vi.mock('../delivery.execution-service.js', () => ({ retrieveExecution: vi.fn(), retrieveCheck: vi.fn() }))
vi.mock('../../harness-sessions/index.js', () => ({ retrieveSession: vi.fn() }))
vi.mock('../../issues/index.js', () => ({ retrieve: vi.fn() }))
vi.mock('../delivery.plan-service.js', () => ({ retrieveBrief: vi.fn() }))
import { authorizeWorkerRequest } from '../delivery.worker-authorization.js'

const grant: DelegationTokenClaims = {
  object: 'projects.delegation-claims', executionId: 'worker', parentExecutionId: 'parent',
  projectId: 'project', runId: 'run', issueIds: ['issue'], capabilities: null, expiresAt: 9999999999,
}
beforeEach(() => verify.mockResolvedValue({ data: grant, error: null }))

describe('delegated hook session authority', () => {
  it.each(['/delivery/runs/:runId/workflow', '/delivery/reports/:reportId/promote'])('denies operator mutation %s for scoped delegates', async (route) => {
    expect(await authorizeWorkerRequest({ organizationId: 'org', token: 'scoped', method: 'POST', route, params: { runId: 'run', reportId: 'report' }, body: {} })).toBe(false)
  })
  it.each([
    ['GET', '/delivery/agent-sessions/:sessionId', 'execution.self.read'],
    ['POST', '/delivery/agent-sessions/:sessionId/update', 'execution.self.write'],
    ['POST', '/delivery/agent-sessions/:sessionId/end', 'execution.self.write'],
  ])('allows only its own %s %s with %s', async (method, route, capability) => {
    const input = { organizationId: 'org', token: 'scoped', method, route, params: { sessionId: 'worker' }, body: {} }
    expect(await authorizeWorkerRequest(input)).toBe(true)
    expect(await authorizeWorkerRequest({ ...input, params: { sessionId: 'parent' } })).toBe(false)
    verify.mockResolvedValue({ data: { ...grant, capabilities: [] }, error: null })
    expect(await authorizeWorkerRequest(input)).toBe(false)
    verify.mockResolvedValue({ data: { ...grant, capabilities: [capability] }, error: null })
    expect(await authorizeWorkerRequest(input)).toBe(true)
    verify.mockResolvedValue({ data: null, error: { code: 'revoked' } })
    expect(await authorizeWorkerRequest(input)).toBe(false)
  })

  it.each(['GET', 'POST'])('keeps %s root session collection denied', async (method) => {
    expect(await authorizeWorkerRequest({ organizationId: 'org', token: 'scoped', method,
      route: '/delivery/agent-sessions', params: {}, body: { parentSessionId: 'worker' },
    })).toBe(false)
  })
})
