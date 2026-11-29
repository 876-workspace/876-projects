import { describe, expect, it, vi } from 'vitest'
import { runProviderSideEffects } from '../../../workers/development-provider.js'
import * as externalWorkItems from '../index.js'

vi.mock('../../../modules/work-structure/index.js', () => ({
  listWorkflowStates: vi.fn().mockResolvedValue({ data: [] }),
}))

describe('Outbound sync queue and deferred patterns (Finding 11)', () => {
  it('calls syncIssueOutbound when work-item.updated automation event is processed', async () => {
    const syncIssueSpy = vi
      .spyOn(externalWorkItems, 'syncIssueOutbound')
      .mockResolvedValue({ synced: true })

    const result = await runProviderSideEffects({
      id: 'evt_1',
      tenantId: 'tenant_1',
      type: 'work-item.updated',
      subjectType: 'work-item',
      subjectId: 'iss_queue_1',
      payload: { organizationId: 'org_1' },
      causationDepth: 0,
      attempts: 0,
      claimedAt: null,
      processedAt: null,
      createdAt: 100n,
    } as any)

    expect(result.failed).toBe(false)
    expect(syncIssueSpy).toHaveBeenCalledWith('tenant_1', 'iss_queue_1')
    syncIssueSpy.mockRestore()
  })

  it('calls syncIssueOutbound when work-item.state-changed automation event is processed', async () => {
    const syncIssueSpy = vi
      .spyOn(externalWorkItems, 'syncIssueOutbound')
      .mockResolvedValue({ synced: true })

    const result = await runProviderSideEffects({
      id: 'evt_2',
      tenantId: 'tenant_1',
      type: 'work-item.state-changed',
      subjectType: 'work-item',
      subjectId: 'iss_queue_2',
      payload: { organizationId: 'org_1', toStatus: 'todo' },
      causationDepth: 0,
      attempts: 0,
      claimedAt: null,
      processedAt: null,
      createdAt: 100n,
    } as any)

    expect(result.failed).toBe(false)
    expect(syncIssueSpy).toHaveBeenCalledWith('tenant_1', 'iss_queue_2')
    syncIssueSpy.mockRestore()
  })

  it('reports a failed outbound sync so the event retries instead of dropping it', async () => {
    const syncIssueSpy = vi
      .spyOn(externalWorkItems, 'syncIssueOutbound')
      .mockRejectedValue(new Error('github unavailable'))

    const result = await runProviderSideEffects({
      id: 'evt_3',
      tenantId: 'tenant_1',
      type: 'work-item.updated',
      subjectType: 'work-item',
      subjectId: 'iss_queue_3',
      payload: { organizationId: 'org_1' },
      causationDepth: 0,
      attempts: 0,
      claimedAt: null,
      processedAt: null,
      createdAt: 100n,
    } as any)

    expect(result.failed).toBe(true)
    syncIssueSpy.mockRestore()
  })
})
