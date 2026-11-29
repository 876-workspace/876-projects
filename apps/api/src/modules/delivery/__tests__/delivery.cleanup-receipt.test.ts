import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveTenant: vi.fn(),
  getModuleState: vi.fn(),
  retrieveRun: vi.fn(),
  findCleanupReceipt: vi.fn(),
  retrieveCleanupReceipt: vi.fn(),
  upsertCleanupReceipt: vi.fn(),
}))

vi.mock('../../tenants/index.js', () => ({
  resolveTenant: mocks.resolveTenant,
}))

vi.mock('../delivery.repository.js', () => ({
  getModuleState: mocks.getModuleState,
  retrieveRun: mocks.retrieveRun,
  findCleanupReceipt: mocks.findCleanupReceipt,
  retrieveCleanupReceipt: mocks.retrieveCleanupReceipt,
  upsertCleanupReceipt: mocks.upsertCleanupReceipt,
}))

import {
  getCleanupReceipt,
  retrieveCleanupReceipt,
  upsertCleanupReceipt,
} from '../delivery.service.js'

describe('delivery cleanup_receipt service', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.resolveTenant.mockResolvedValue({ id: 'ten_1' })
    mocks.getModuleState.mockResolvedValue({ isEnabled: true })
    mocks.retrieveRun.mockResolvedValue({
      id: 'imprun_1',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      issueId: 'iss_1',
      status: 'verifying',
    })
  })

  it('creates a cleanup receipt and preserves the same receipt id on repeated upsert', async () => {
    mocks.findCleanupReceipt.mockResolvedValueOnce(null)
    mocks.upsertCleanupReceipt.mockImplementation(async (params) => ({
      ...params,
      createdAt: 1000n,
      updatedAt: params.now,
    }))

    const created = await upsertCleanupReceipt('org_1', 'imprun_1', {
      steps: [{ name: 'plan-import', status: 'done', detail: 'Imported.' }],
      remaining: ['/worktrees/dirty'],
    })
    expect(created.error).toBeNull()
    expect(created.data?.object).toBe('projects.cleanup-receipt')
    expect(created.data?.id).toMatch(/^rcr_/)
    expect(created.data?.remaining).toEqual(['/worktrees/dirty'])
    expect(created.data?.recovery).toContain('/worktrees/dirty')
    expect(created.data?.recovery).toContain(
      'Re-run eight76 run finalize --run imprun_1.'
    )

    const existingId = created.data!.id
    mocks.findCleanupReceipt.mockResolvedValueOnce({
      id: existingId,
      tenantId: 'ten_1',
      runId: 'imprun_1',
      steps: [],
      remaining: ['/worktrees/dirty'],
      recovery: created.data!.recovery,
      createdAt: 1000n,
      updatedAt: 1000n,
    })

    const updated = await upsertCleanupReceipt('org_1', 'imprun_1', {
      steps: [{ name: 'plan-import', status: 'done', detail: 'Imported.' }],
      remaining: [],
    })
    expect(updated.error).toBeNull()
    expect(updated.data?.id).toBe(existingId)
    expect(updated.data?.remaining).toEqual([])
    expect(updated.data?.recovery).toBeNull()
  })

  it('retrieves a cleanup receipt by run id or receipt id and returns 404 when absent', async () => {
    mocks.findCleanupReceipt.mockResolvedValue(null)
    const missing = await getCleanupReceipt('org_1', 'imprun_1')
    expect(missing.data).toBeNull()
    expect(missing.error?.code).toBe('projects/cleanup-receipt-not-found')
    expect(missing.error?.httpStatus).toBe(404)

    mocks.retrieveCleanupReceipt.mockResolvedValue({
      id: 'rcr_123',
      tenantId: 'ten_1',
      runId: 'imprun_1',
      steps: [{ name: 'receipt', status: 'done', detail: 'Saved.' }],
      remaining: [],
      recovery: null,
      createdAt: 1000n,
      updatedAt: 1010n,
    })

    const found = await retrieveCleanupReceipt('org_1', 'rcr_123')
    expect(found.error).toBeNull()
    expect(found.data).toMatchObject({
      object: 'projects.cleanup-receipt',
      id: 'rcr_123',
      runId: 'imprun_1',
      remaining: [],
      recovery: null,
    })
  })
})
