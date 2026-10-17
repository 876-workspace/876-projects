import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ verify: vi.fn() }))
vi.mock('../delivery.delegation-service.js', () => ({
  verifyDelegationToken: mocks.verify,
}))
const { authorizeWorkerRequest } =
  await import('../delivery.worker-authorization.js')

const grant = {
  object: 'projects.delegation-claims',
  executionId: 'agex_1',
  parentExecutionId: 'agex_0',
  projectId: 'prj_1',
  runId: 'run_1',
  issueIds: ['iss_1'],
  capabilities: null,
  expiresAt: 9_999_999_999,
}
const actor = { kind: 'execution', id: 'agex_1' }
function request(
  operation: 'context' | 'apply',
  body: Record<string, unknown>,
  projectId = 'prj_1'
) {
  return {
    organizationId: 'org_1',
    token: 'pjdt_test',
    method: 'POST',
    route: `/projects/:projectId/docs/${operation}`,
    params: { projectId },
    body,
  }
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.verify.mockResolvedValue({ data: grant, error: null })
})

describe('delegated Docs authority', () => {
  it('allows context only in the granted project, run and issue', async () => {
    await expect(
      authorizeWorkerRequest(
        request('context', { runId: 'run_1', issueId: 'iss_1' })
      )
    ).resolves.toBe(true)
    await expect(
      authorizeWorkerRequest(request('context', { runId: 'other' }))
    ).resolves.toBe(false)
    await expect(
      authorizeWorkerRequest(request('context', { issueId: 'other' }))
    ).resolves.toBe(false)
    await expect(
      authorizeWorkerRequest(request('context', {}, 'other'))
    ).resolves.toBe(false)
  })
  it('allows attributed draft patches, attestations and blockers', async () => {
    const patch = {
      operation: 'patch',
      runId: 'run_1',
      pageRef: 'page_1',
      executionId: 'agex_1',
      draftedBy: actor,
      sections: [
        {
          key: 'overview',
          title: 'Overview',
          order: 0,
          owner: 'authored',
          bodyMarkdown: 'Updated behavior.',
          expectedVersion: 1,
        },
      ],
    }
    await expect(authorizeWorkerRequest(request('apply', patch))).resolves.toBe(
      true
    )
    await expect(
      authorizeWorkerRequest(
        request('apply', {
          operation: 'attest',
          runId: 'run_1',
          obligationId: 'obl_1',
          actor,
          reason: 'Contract unchanged.',
          sourceRevision: 'sha',
        })
      )
    ).resolves.toBe(true)
    await expect(
      authorizeWorkerRequest(
        request('apply', {
          operation: 'blocked',
          runId: 'run_1',
          obligationId: 'obl_1',
          actor,
          blockReason: 'source-uncertain',
        })
      )
    ).resolves.toBe(true)
    await expect(
      authorizeWorkerRequest(
        request('apply', { ...patch, executionId: 'other' })
      )
    ).resolves.toBe(false)
    await expect(
      authorizeWorkerRequest(request('apply', { ...patch, runId: 'other' }))
    ).resolves.toBe(false)
  })
  it('denies human impersonation and waivers even inside the granted run', async () => {
    await expect(
      authorizeWorkerRequest(
        request('apply', {
          operation: 'attest',
          runId: 'run_1',
          obligationId: 'obl_1',
          actor: { kind: 'user', id: 'user_1' },
          reason: 'No change.',
          sourceRevision: 'sha',
        })
      )
    ).resolves.toBe(false)
    await expect(
      authorizeWorkerRequest(
        request('apply', {
          operation: 'waive',
          runId: 'run_1',
          obligationId: 'obl_1',
          grantedBy: { kind: 'user', id: 'user_1' },
          reason: 'Pretend human grant.',
        })
      )
    ).resolves.toBe(false)
  })
  it('denies missing capabilities, invalid tokens and merge publication', async () => {
    mocks.verify.mockResolvedValue({
      data: { ...grant, capabilities: [] },
      error: null,
    })
    await expect(authorizeWorkerRequest(request('context', {}))).resolves.toBe(
      false
    )
    mocks.verify.mockResolvedValue({
      data: null,
      error: { code: 'unauthorized' },
    })
    await expect(authorizeWorkerRequest(request('context', {}))).resolves.toBe(
      false
    )
    mocks.verify.mockResolvedValue({ data: grant, error: null })
    await expect(
      authorizeWorkerRequest({
        ...request('apply', {}),
        route: '/projects/:projectId/docs/merge-reconcile',
      })
    ).resolves.toBe(false)
  })
})
