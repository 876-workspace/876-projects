import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  findUnique: vi.fn(),
  upsert: vi.fn(),
  appendOutboxEvent: vi.fn(),
}))
vi.mock('../../../db/index.js', () => ({
  prisma: { $transaction: mocks.transaction },
}))
vi.mock('../../automation/index.js', () => ({
  appendOutboxEvent: mocks.appendOutboxEvent,
}))
const { upsertGitHub } = await import('../development-links.repository.js')

const input = {
  id: 'devl_1',
  tenantId: 'tenant_1',
  workItemId: 'iss_1',
  kind: 'pull-request',
  url: 'https://github.com/876/repo/pull/8',
  externalId: '8',
  label: 'Review',
  state: 'open',
  runId: null,
  executionId: null,
  repositoryId: 'repo_1',
  metadata: { source: 'github-webhook' },
  createdAt: 100n,
  updatedAt: 100n,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.transaction.mockImplementation((callback: (tx: unknown) => unknown) =>
    callback({
      workItemDevelopmentLink: {
        findUnique: mocks.findUnique,
        upsert: mocks.upsert,
      },
    })
  )
  mocks.findUnique.mockResolvedValue(null)
  mocks.upsert.mockResolvedValue(input)
})

describe('upsertGitHub', () => {
  const onCreate = () => ({
    trigger: 'development.branch.created',
    payload: { issueId: 'iss_1' },
  })

  it('writes the link and the creation event inside the same transaction', async () => {
    const result = await upsertGitHub(input, 'org_1', { onCreate })
    expect(result.created).toBe(true)
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          workItemId_kind_externalId: {
            workItemId: 'iss_1',
            kind: 'pull-request',
            externalId: '8',
          },
        },
      })
    )
    expect(mocks.appendOutboxEvent).toHaveBeenCalledWith(
      expect.objectContaining({ workItemDevelopmentLink: expect.anything() }),
      expect.objectContaining({
        tenantId: 'tenant_1',
        type: 'development.branch.created',
        subjectId: 'iss_1',
        payload: { organizationId: 'org_1', issueId: 'iss_1' },
      })
    )
  })

  it('forwards payload.deliveryId to appendOutboxEvent for retry deduplication', async () => {
    await upsertGitHub(input, 'org_1', {
      onCreate: () => ({
        trigger: 'development.branch.created',
        payload: { issueId: 'iss_1', deliveryId: 'deliv_123' },
      }),
    })
    expect(mocks.appendOutboxEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        deliveryId: 'deliv_123',
      })
    )
  })

  it('does not reemit the creation event for an existing link', async () => {
    mocks.findUnique.mockResolvedValue({ state: 'open' })
    const result = await upsertGitHub(input, 'org_1', { onCreate })
    expect(result.created).toBe(false)
    expect(mocks.appendOutboxEvent).not.toHaveBeenCalled()
  })

  it('keeps a manual link manual when a webhook refreshes it', async () => {
    mocks.findUnique.mockResolvedValue({
      state: 'open',
      referenceSource: 'manual',
    })
    await upsertGitHub(
      { ...input, tier: 'closing', referenceSource: 'branch' },
      'org_1'
    )
    const update = mocks.upsert.mock.calls[0]![0].update
    expect(update).not.toHaveProperty('tier')
    expect(update).not.toHaveProperty('referenceSource')
  })

  describe('once per link events', () => {
    const onFirst = {
      key: 'defaultBranchSeen',
      event: () => ({
        trigger: 'development.commit.default-branch',
        payload: { issueId: 'iss_1' },
      }),
    }
    const commit = { ...input, kind: 'commit', externalId: 'a'.repeat(40) }

    it('fires when a link first seen on a feature branch later reaches the default branch', async () => {
      // Created by a feature branch push: no default-branch event, no mark.
      await upsertGitHub(commit, 'org_1')
      expect(mocks.appendOutboxEvent).not.toHaveBeenCalled()
      expect(mocks.upsert.mock.calls[0]![0].create.metadata).not.toHaveProperty(
        'defaultBranchSeen'
      )

      mocks.findUnique.mockResolvedValue({
        state: 'open',
        metadata: { source: 'github-webhook' },
      })
      await upsertGitHub(commit, 'org_1', { onFirst })
      expect(mocks.appendOutboxEvent).toHaveBeenCalledOnce()
      expect(mocks.appendOutboxEvent.mock.calls[0]![1]).toMatchObject({
        type: 'development.commit.default-branch',
      })
      expect(mocks.upsert.mock.calls[1]![0].update.metadata).toMatchObject({
        defaultBranchSeen: true,
      })
    })

    it('fires once: never again after the mark, and an unrelated call keeps the mark', async () => {
      mocks.findUnique.mockResolvedValue({
        state: 'open',
        metadata: { defaultBranchSeen: true },
      })
      await upsertGitHub(commit, 'org_1', { onFirst })
      expect(mocks.appendOutboxEvent).not.toHaveBeenCalled()
      await upsertGitHub(commit, 'org_1')
      expect(mocks.upsert.mock.calls[1]![0].update.metadata).toMatchObject({
        defaultBranchSeen: true,
      })
    })

    it('fires on creation when the commit is first seen on the default branch', async () => {
      await upsertGitHub(commit, 'org_1', { onFirst })
      expect(mocks.appendOutboxEvent).toHaveBeenCalledOnce()
    })
  })
})
