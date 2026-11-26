import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { HumanPrincipal } from '@876/projects/teams'
import type { CoreTeamPerson } from '../../../platform/team-identity.js'

const db = vi.hoisted(() => ({
  projectFindFirst: vi.fn(),
  projectUpdate: vi.fn(),
  memberFindMany: vi.fn(),
  memberFindUnique: vi.fn(),
  memberCreate: vi.fn(),
  memberUpdate: vi.fn(),
  memberUpdateMany: vi.fn(),
  memberDelete: vi.fn(),
  memberDeleteMany: vi.fn(),
  eventCreateMany: vi.fn(),
  transaction: vi.fn(),
}))
vi.mock('../teams.repository.js', () => ({
  prisma: {
    project: { findFirst: db.projectFindFirst, update: db.projectUpdate },
    projectMember: {
      findMany: db.memberFindMany,
      findUnique: db.memberFindUnique,
      create: db.memberCreate,
      update: db.memberUpdate,
      updateMany: db.memberUpdateMany,
      delete: db.memberDelete,
      deleteMany: db.memberDeleteMany,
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
  db.memberCreate.mockResolvedValue(row)
  db.memberFindUnique.mockResolvedValue(row)
  db.memberUpdate.mockResolvedValue(row)
  db.memberUpdateMany.mockResolvedValue({ count: 1 })
  db.memberDelete.mockResolvedValue(row)
  db.memberDeleteMany.mockResolvedValue({ count: 0 })
  db.memberFindMany.mockResolvedValue([])
  db.transaction.mockImplementation((fn: (tx: unknown) => unknown) =>
    fn({
      project: { update: db.projectUpdate },
      projectMember: {
        findMany: db.memberFindMany,
        create: db.memberCreate,
        update: db.memberUpdate,
        updateMany: db.memberUpdateMany,
        deleteMany: db.memberDeleteMany,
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
    expect(db.memberCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'u2',
          membershipId: 'm2',
          role: 'lead',
        }),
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
    expect(db.memberDelete).not.toHaveBeenCalled()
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
