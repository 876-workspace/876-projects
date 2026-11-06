import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  receipt: {
    createMany: vi.fn(),
    findUniqueOrThrow: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
  },
  preview: { deleteMany: vi.fn() },
}))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    gitHubWebhookReceipt: db.receipt,
    codePullRequestPreview: db.preview,
  },
}))

import * as repository from '../code.repository.js'

beforeEach(() => vi.resetAllMocks())

describe('webhook receipts', () => {
  it('deduplicates webhook deliveries without resetting processed state', async () => {
    await repository.enqueueWebhook('delivery1', '7', '88', '900')
    expect(db.receipt.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({ installationId: '7', externalId: '900' }),
      ],
      skipDuplicates: true,
    })
  })

  it('leases a due receipt using atomic compare-and-set', async () => {
    db.receipt.updateMany.mockResolvedValue({ count: 1 })
    expect(await repository.claimWebhook('delivery1')).toBe(true)
    expect(db.receipt.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        deliveryId: 'delivery1',
        status: 'pending',
      }),
      data: expect.objectContaining({ nextAttemptAt: expect.any(BigInt) }),
    })
  })

  it('retains receipts for 30 days, then deletes processed ones and clears payloads', async () => {
    db.receipt.deleteMany.mockResolvedValue({ count: 3 })
    db.receipt.updateMany.mockResolvedValue({ count: 2 })
    db.preview.deleteMany.mockResolvedValue({ count: 1 })
    const at = 1_800_000_000
    const cutoff = BigInt(at - 30 * 24 * 60 * 60)
    expect(await repository.purgeReceipts(at)).toEqual({
      deleted: 3,
      cleared: 2,
      previews: 1,
    })
    expect(db.receipt.deleteMany).toHaveBeenCalledWith({
      where: { status: 'processed', createdAt: { lt: cutoff } },
    })
    expect(db.receipt.updateMany.mock.calls[0]?.[0].where.createdAt).toEqual({
      lt: cutoff,
    })
  })
})

describe('persisted pull request transition', () => {
  it('stores the derived triggers on first derivation and returns them unchanged on retry', async () => {
    const tx = {
      gitHubWebhookReceipt: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
    }
    tx.gitHubWebhookReceipt.findUnique.mockResolvedValueOnce({
      payload: { action: 'closed' },
    })
    const first = await repository.persistDerivedTriggers(tx as never, 'd1', [
      'development.pull-request.merged',
    ])
    expect(first).toEqual(['development.pull-request.merged'])
    expect(tx.gitHubWebhookReceipt.update).toHaveBeenCalledWith({
      where: { deliveryId: 'd1' },
      data: {
        payload: {
          action: 'closed',
          derivedTriggers: ['development.pull-request.merged'],
        },
      },
    })

    // The retry derives nothing (state already committed) but gets the stored list.
    tx.gitHubWebhookReceipt.update.mockClear()
    tx.gitHubWebhookReceipt.findUnique.mockResolvedValueOnce({
      payload: {
        action: 'closed',
        derivedTriggers: ['development.pull-request.merged'],
      },
    })
    const retry = await repository.persistDerivedTriggers(tx as never, 'd1', [])
    expect(retry).toEqual(['development.pull-request.merged'])
    expect(tx.gitHubWebhookReceipt.update).not.toHaveBeenCalled()
  })
})
