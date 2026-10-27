import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ transaction: vi.fn(), findUnique: vi.fn(), upsert: vi.fn(), appendOutboxEvent: vi.fn() }))
vi.mock('../../../db/index.js', () => ({ prisma: { $transaction: mocks.transaction } }))
vi.mock('../../automation/index.js', () => ({ appendOutboxEvent: mocks.appendOutboxEvent }))
const { upsertGitHub } = await import('../development-links.repository.js')

const input = {
  id: 'devl_1', tenantId: 'tenant_1', workItemId: 'iss_1', kind: 'pull-request',
  url: 'https://github.com/876/repo/pull/8', externalId: '8', label: 'Review',
  state: 'open', runId: null, executionId: null, repositoryId: 'repo_1',
  metadata: { source: 'github-webhook' }, createdAt: 100n, updatedAt: 100n,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.transaction.mockImplementation((callback: (tx: unknown) => unknown) => callback({
    workItemDevelopmentLink: { findUnique: mocks.findUnique, upsert: mocks.upsert },
  }))
  mocks.findUnique.mockResolvedValue(null)
  mocks.upsert.mockResolvedValue(input)
})

describe('upsertGitHub', () => {
  it('writes the PR link and opened event inside the same transaction', async () => {
    await upsertGitHub(input, 'org_1', 'development.pull-request.opened')
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { workItemId_kind_externalId: { workItemId: 'iss_1', kind: 'pull-request', externalId: '8' } },
    }))
    expect(mocks.appendOutboxEvent).toHaveBeenCalledWith(
      expect.objectContaining({ workItemDevelopmentLink: expect.anything() }),
      expect.objectContaining({ tenantId: 'tenant_1', type: 'development.pull-request.opened', subjectId: 'iss_1' })
    )
  })

  it('does not reemit an event for an unchanged PR state', async () => {
    mocks.findUnique.mockResolvedValue({ state: 'open' })
    await upsertGitHub(input, 'org_1', 'development.pull-request.opened')
    expect(mocks.appendOutboxEvent).not.toHaveBeenCalled()
  })
})
