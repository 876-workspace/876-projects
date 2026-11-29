import { describe, expect, it, vi } from 'vitest'
import type { Deliverable } from '../../../db/generated/prisma/client.js'
import { createDeliverablesService } from '../deliverables.service.js'
import type { DeliverablesRepositoryPrisma } from '../deliverables.repository.js'

function fixture(status = 'planned') {
  const row: Deliverable = { id: 'dlv_1', tenantId: 'tenant_1', engagementId: 'eng_1', projectId: 'prj_1', goalId: null, releaseId: null, name: 'Website', description: '', status, targetAt: null, acceptanceApprovalId: null, previewUrl: null, createdAt: 1n, updatedAt: 1n }
  const deliverable = {
    findFirst: vi.fn(async ({ where }: { where: { id: string; tenantId: string } }) => where.id === row.id && where.tenantId === row.tenantId ? row : null),
    updateMany: vi.fn(async ({ where, data }: { where: { tenantId: string; status: string }; data: Partial<Deliverable> }) => {
      if (where.tenantId !== row.tenantId || where.status !== row.status) return { count: 0 }
      Object.assign(row, data)
      return { count: 1 }
    }),
  }
  const prisma = {
    tenant: { findUnique: async ({ where }: { where: { organizationId: string } }) => ({ id: where.organizationId === 'org_1' ? 'tenant_1' : 'tenant_2', organizationId: where.organizationId }) },
    project: { findFirst: async () => ({ id: 'prj_1', tenantId: 'tenant_1', name: 'Website', key: 'WEB' }) },
    goal: { findFirst: async () => ({ id: 'goal_1', projectId: 'other_project' }) },
    release: { findFirst: async () => null },
    engagement: { findFirst: async () => ({ id: 'eng_1', tenantId: 'tenant_1', status: 'active' }) },
    engagementProject: { findFirst: async () => ({ tenantId: 'tenant_1', engagementId: 'eng_1', projectId: 'prj_1', role: 'primary' }) },
    deliverable,
  } as unknown as DeliverablesRepositoryPrisma
  return { row, deliverable, service: createDeliverablesService({ prisma, now: () => 10 }) }
}

describe('deliverables service', () => {
  it.each([
    ['planned', 'in_progress'], ['planned', 'ready_for_review'],
    ['in_progress', 'planned'], ['in_progress', 'ready_for_review'],
    ['ready_for_review', 'in_progress'], ['ready_for_review', 'rejected'],
    ['rejected', 'in_progress'], ['rejected', 'ready_for_review'],
  ])('moves from %s to %s', async (from, to) => {
    const f = fixture(from)
    const result = await f.service.transition('org_1', 'dlv_1', { status: to })
    expect(result.data).toMatchObject({ id: 'dlv_1', status: to })
    expect(result.error).toBeNull()
  })

  it('rejects direct acceptance without an approval', async () => {
    const f = fixture('ready_for_review')
    const result = await f.service.transition('org_1', 'dlv_1', { status: 'accepted' })
    expect(result.error?.code).toBe('projects/customers-deliverable-approval-required')
    expect(f.deliverable.updateMany).not.toHaveBeenCalled()
  })

  it('rejects invalid transitions without writing', async () => {
    const f = fixture('planned')
    const result = await f.service.transition('org_1', 'dlv_1', { status: 'rejected' })
    expect(result.error?.code).toBe('projects/customers-deliverable-invalid-transition')
    expect(f.deliverable.updateMany).not.toHaveBeenCalled()
  })

  it('does not expose or transition another tenant’s deliverable', async () => {
    const f = fixture('ready_for_review')
    const result = await f.service.transition('org_2', 'dlv_1', { status: 'in_progress' })
    expect(result.error?.code).toBe('projects/customers-deliverable-not-found')
    expect(f.deliverable.updateMany).not.toHaveBeenCalled()
  })

  it('rejects a goal belonging to a different project', async () => {
    const f = fixture()
    const result = await f.service.create('org_1', { engagementId: 'eng_1', projectId: 'prj_1', goalId: 'goal_1', name: 'Website' })
    expect(result.error?.code).toBe('projects/customers-deliverable-goal-mismatch')
  })

  it('rejects a missing or cross-tenant release', async () => {
    const f = fixture()
    const result = await f.service.create('org_1', { engagementId: 'eng_1', projectId: 'prj_1', releaseId: 'rel_1', name: 'Website' })
    expect(result.error?.code).toBe('projects/customers-deliverable-release-mismatch')
  })
})
