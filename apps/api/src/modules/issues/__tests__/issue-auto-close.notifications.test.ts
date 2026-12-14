import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SerializedIssue } from '../issues.serializers.js'

const mocks = vi.hoisted(() => ({
  followers: vi.fn(),
  project: vi.fn(),
  directory: vi.fn(),
  team: vi.fn(),
  projectAccess: vi.fn(),
  eligible: vi.fn(),
  write: vi.fn(),
}))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    follower: { findMany: mocks.followers },
    project: { findFirst: mocks.project },
  },
}))
vi.mock('../../../platform/team-identity.js', () => ({
  loadCoreTeamPeople: mocks.directory,
  teamPrincipal: (_tenant: string, person: unknown) => person,
}))
vi.mock('../../teams/index.js', () => ({ canReadTeamIssue: mocks.team }))
vi.mock('../../software/project-access.js', () => ({
  evaluateProjectAccess: mocks.projectAccess,
}))
vi.mock('../../automation/index.js', () => ({
  createNotificationRecord: mocks.write,
  filterEnabledRecipients: mocks.eligible,
}))

const { notifyOfAutomaticClose } =
  await import('../issue-auto-close.notifications.js')

const candidate = {
  id: 'iss_1',
  teamId: 'team_1',
  tenantId: 'tenant_1',
  organizationId: 'org_1',
  identifier: 'ISS-1',
  revision: 12,
  policyRevision: 3,
  destinationKey: 'canceled',
  destinationStateId: 'canceled',
}
const issue = {
  id: candidate.id,
  identifier: candidate.identifier,
  projectId: 'prj_1',
  revision: 13,
} as SerializedIssue
const person = (userId: string, status = 'active') => ({
  membershipId: `m_${userId}`,
  status,
  userId,
  projectsAccess: true,
  memberType: 'member',
  permissions: ['issues.view'],
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.followers.mockResolvedValue(
    ['allowed', 'backup', 'disabled', 'departed', 'no-team', 'no-project'].map(
      (userId) => ({ userId })
    )
  )
  mocks.directory.mockResolvedValue([
    person('allowed'),
    person('backup'),
    person('disabled'),
    person('departed', 'inactive'),
    person('no-team'),
    person('no-project'),
    person('not-following'),
  ])
  mocks.project.mockResolvedValue({
    id: 'prj_1',
    tenantId: 'tenant_1',
    visibility: 'organization',
  })
  mocks.team.mockImplementation(async ({ userId }) => userId !== 'no-team')
  mocks.projectAccess.mockImplementation(async (_project, { userId }) => ({
    allowed: userId !== 'no-project',
  }))
  mocks.eligible.mockResolvedValue(['allowed', 'backup'])
})
describe('automatic closure subscriber notices', () => {
  it('uses current follows, current record access, automation preferences and a per-revision dedupe key', async () => {
    await notifyOfAutomaticClose(candidate, issue, new Map())
    expect(mocks.followers).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: 'tenant_1',
          subjectType: 'work-item',
          subjectId: 'iss_1',
          unsubscribed: false,
        },
      })
    )
    expect(mocks.eligible).toHaveBeenCalledWith('tenant_1', 'automation', [
      'allowed',
      'backup',
      'disabled',
    ])
    expect(mocks.write).toHaveBeenCalledTimes(2)
    expect(mocks.write).toHaveBeenCalledWith(
      'tenant_1',
      expect.objectContaining({
        userId: 'backup',
        dedupeKey: 'issue-auto-close:tenant_1:iss_1:13:backup',
      })
    )
    expect(mocks.write).toHaveBeenCalledWith(
      'tenant_1',
      expect.objectContaining({
        userId: 'allowed',
        subjectId: 'iss_1',
        kind: 'automation',
        dedupeKey: 'issue-auto-close:tenant_1:iss_1:13:allowed',
      })
    )
  })
})
