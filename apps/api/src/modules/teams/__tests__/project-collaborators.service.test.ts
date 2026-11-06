import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { HumanPrincipal } from '@876/projects/teams'
import type { CoreTeamPerson } from '../../../platform/team-identity.js'

const db = vi.hoisted(() => ({
  projectFindFirst: vi.fn(),
  projectUpdate: vi.fn(),
  collaboratorFindMany: vi.fn(),
  collaboratorFindUnique: vi.fn(),
  collaboratorUpsert: vi.fn(),
  collaboratorUpdate: vi.fn(),
  collaboratorUpdateMany: vi.fn(),
  collaboratorDelete: vi.fn(),
  memberUpdateMany: vi.fn(),
  memberUpsert: vi.fn(),
  eventCreateMany: vi.fn(),
  transaction: vi.fn(),
}))
vi.mock('../teams.repository.js', () => ({
  prisma: {
    project: { findFirst: db.projectFindFirst, update: db.projectUpdate },
    projectCollaborator: {
      findMany: db.collaboratorFindMany,
      findUnique: db.collaboratorFindUnique,
      upsert: db.collaboratorUpsert,
      update: db.collaboratorUpdate,
      updateMany: db.collaboratorUpdateMany,
      delete: db.collaboratorDelete,
    },
    $transaction: db.transaction,
  },
}))
import * as service from '../project-collaborators.service.js'
import { TeamOperationError } from '../teams.service.js'

const principal: HumanPrincipal = {
  kind: 'human',
  tenantId: 't1',
  membershipId: 'm1',
  activeMembership: true,
  activeAppAssignment: true,
  memberType: 'member',
  permissions: ['projects.edit'],
}
const person: CoreTeamPerson = {
  membershipId: 'm2',
  userId: 'u2',
  organizationRole: 'member',
  status: 'active',
  memberType: 'member',
  projectsAccess: true,
  permissions: [],
}
const row = {
  id: 'pc1',
  tenantId: 't1',
  projectId: 'p1',
  membershipId: 'm2',
  role: 'lead',
  createdAt: 10n,
}
beforeEach(() => {
  vi.clearAllMocks()
  db.projectFindFirst.mockResolvedValue({
    id: 'p1',
    tenantId: 't1',
    leadMembershipId: null,
    leadUserId: null,
    status: 'active',
    health: 'no-signal',
    startDate: null,
    targetDate: null,
    startDatePrecision: 'day',
    targetDatePrecision: 'day',
    archivedAt: null,
  })
  db.projectUpdate.mockResolvedValue({})
  db.collaboratorUpsert.mockResolvedValue(row)
  db.collaboratorFindUnique.mockResolvedValue(row)
  db.collaboratorUpdate.mockResolvedValue(row)
  db.collaboratorUpdateMany.mockResolvedValue({ count: 1 })
  db.collaboratorDelete.mockResolvedValue(row)
  db.collaboratorFindMany.mockResolvedValue([row])
  db.transaction.mockImplementation((fn: (tx: unknown) => unknown) =>
    fn({
      project: { update: db.projectUpdate },
      projectCollaborator: {
        upsert: db.collaboratorUpsert,
        update: db.collaboratorUpdate,
        updateMany: db.collaboratorUpdateMany,
      },
      projectMember: {
        updateMany: db.memberUpdateMany,
        upsert: db.memberUpsert,
      },
      activityEvent: { createMany: db.eventCreateMany },
    })
  )
})

describe('Project collaborators', () => {
  it('stores organization Membership identity and synchronizes the human lead field', async () => {
    const result = await service.add(principal, 'p1', 'm2', 'lead', [person])
    expect(result).toMatchObject({ membershipId: 'm2', role: 'lead' })
    expect(db.projectUpdate).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { leadUserId: 'u2', leadMembershipId: 'm2' },
    })
    expect(db.memberUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { projectId_userId: { projectId: 'p1', userId: 'u2' } },
        create: expect.objectContaining({ userId: 'u2', role: 'lead' }),
      })
    )
    expect(db.eventCreateMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          tenantId: 't1',
          entityType: 'project',
          entityId: 'p1',
          eventType: 'project.lead_changed',
          actorType: 'user',
          actorId: 'm1',
        }),
      ],
    })
    expect(db.collaboratorUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ membershipId: 'm2', role: 'lead' }),
      })
    )
  })
  it('rejects a person without active Projects assignment', async () => {
    await expect(
      service.add(principal, 'p1', 'm2', 'editor', [
        { ...person, projectsAccess: false },
      ])
    ).rejects.toMatchObject({ code: 'projects/forbidden' })
  })
  it('does not allow removal of the human project lead', async () => {
    db.projectFindFirst.mockResolvedValue({
      id: 'p1',
      tenantId: 't1',
      leadMembershipId: 'm2',
      leadUserId: 'u2',
    })
    await expect(service.remove(principal, 'p1', 'm2')).rejects.toMatchObject({
      code: 'projects/project-lead-collaborator-required',
    })
    expect(db.collaboratorDelete).not.toHaveBeenCalled()
  })
  it('requires the edit permission for collaborator changes', async () => {
    await expect(
      service.add(
        { ...principal, permissions: ['projects.view'] },
        'p1',
        'm2',
        'editor',
        [person]
      )
    ).rejects.toBeInstanceOf(TeamOperationError)
  })
})
