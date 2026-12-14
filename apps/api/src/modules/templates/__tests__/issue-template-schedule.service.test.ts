import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const schedules = { findMany: vi.fn(), create: vi.fn(), updateMany: vi.fn() }
  return {
    schedules,
    template: vi.fn(),
    version: vi.fn(),
    directory: vi.fn(),
    effective: vi.fn(),
    entitlements: vi.fn(),
    access: vi.fn(),
    createIssue: vi.fn(),
  }
})
vi.mock('../../../db/index.js', () => ({
  prisma: {
    issueTemplateSchedule: mocks.schedules,
    projectTemplate: { findFirst: mocks.template },
    projectTemplateVersion: { findFirst: mocks.version },
  },
}))
vi.mock('../../../platform/team-identity.js', () => ({
  loadCoreTeamPeople: mocks.directory,
  teamPrincipal: vi.fn(),
}))
vi.mock('../../../platform/module-entitlements.js', () => ({
  resolveModuleEntitlements: mocks.entitlements,
}))
vi.mock('../../module-state/index.js', () => ({
  effectiveModules: mocks.effective,
}))
vi.mock('../../software/project-access.js', () => ({
  evaluateProjectAccess: mocks.access,
  isOrganizationAdminRole: vi.fn(),
}))
vi.mock('../issue-templates.service.js', () => ({
  createIssueFromTemplate: mocks.createIssue,
}))

import {
  addSchedule,
  drainIssueTemplateSchedules,
  listSchedules,
  nextOccurrence,
  pauseSchedule,
  validStart,
} from '../issue-template-schedule.service.js'

const scope = { tenantId: 'a', templateId: 'tpl', projectId: 'prj' }
const now = 900_000
const due = BigInt(now - 60)
const row = {
  ...scope,
  id: 'schedule',
  createdByUserId: 'user',
  title: 'Weekly check',
  interval: 'weekly',
  templateVersion: 4,
  status: 'active',
  nextRunAt: due,
  lastRunAt: null,
  lastIssueId: null,
  suspendedReason: null,
  retryAfter: 0n,
  project: {
    tenant: { organizationId: 'org' },
    visibility: 'private',
    archivedAt: null,
  },
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.schedules.findMany.mockResolvedValue([row])
  mocks.schedules.create.mockResolvedValue(row)
  mocks.schedules.updateMany.mockResolvedValue({ count: 1 })
  mocks.template.mockResolvedValue({ currentVersion: 5 })
  mocks.version.mockResolvedValue({
    definition: {
      schemaVersion: 1,
      defaults: { description: 'Template body' },
    },
  })
  mocks.directory.mockResolvedValue([
    {
      userId: 'user',
      membershipId: 'member',
      status: 'active',
      projectsAccess: true,
      permissions: ['issues.create'],
      memberType: 'member',
    },
  ])
  mocks.entitlements.mockResolvedValue(['projects', 'issues'])
  mocks.effective.mockResolvedValue({
    data: ['projects', 'issues'],
    error: null,
  })
  mocks.access.mockResolvedValue({ allowed: true })
  mocks.createIssue.mockImplementation(async (_org, _tpl, _body, context) => {
    await context.inCreateTransaction(
      { transactionClient: { issueTemplateSchedule: mocks.schedules } },
      { id: 'new-issue' }
    )
    return { data: { id: 'new-issue' }, error: null }
  })
})

describe('Issue template recurrence', () => {
  it('uses the original UTC cadence and skips backlog after an outage', () => {
    expect(nextOccurrence(100, 100, 'daily')).toBe(86_500)
    expect(nextOccurrence(100, 259_301, 'daily')).toBe(345_700)
    expect(nextOccurrence(100, 200, 'weekly')).toBe(604_900)
    expect(validStart(now, now)).toBe(false)
    expect(validStart(now + 370 * 86400, now)).toBe(false)
    expect(validStart(now + 60, now)).toBe(true)
  })
  it('pins the version and scopes all reads and stops to the verified owner', async () => {
    await addSchedule(scope, 'user', {
      title: 'Check',
      interval: 'weekly',
      firstRunAt: now + 60,
    })
    expect(mocks.schedules.create.mock.calls[0][0].data).toMatchObject({
      ...scope,
      createdByUserId: 'user',
      templateVersion: 5,
    })
    await listSchedules(scope, 'user')
    expect(mocks.schedules.findMany.mock.calls[0][0].where).toEqual({
      ...scope,
      createdByUserId: 'user',
    })
    await pauseSchedule(scope, 'schedule', 'user')
    expect(mocks.schedules.updateMany.mock.calls[0][0].where).toEqual({
      ...scope,
      id: 'schedule',
      createdByUserId: 'user',
    })
  })
  it('rejects a template that would create a child in another Project or shared scope', async () => {
    for (const projectId of ['another', null]) {
      mocks.version.mockResolvedValue({
        definition: {
          schemaVersion: 1,
          defaults: {},
          subIssues: [{ title: 'Child', defaults: { projectId } }],
        },
      })
      expect(
        await addSchedule(scope, 'user', {
          title: 'Check',
          interval: 'weekly',
          firstRunAt: now + 60,
        })
      ).toBe('template-unavailable')
    }
    expect(mocks.schedules.create).not.toHaveBeenCalled()
  })
  it('rechecks write/organization permissions and atomically advances the exact due slot with Issue creation', async () => {
    expect(await drainIssueTemplateSchedules(100, now)).toEqual({
      created: 1,
      suspended: 0,
      skipped: 0,
      retried: 0,
    })
    expect(mocks.schedules.findMany.mock.calls[0][0]).toMatchObject({
      take: 10,
      where: { nextRunAt: { lte: BigInt(now) } },
    })
    expect(mocks.access).toHaveBeenCalledWith(
      expect.objectContaining({ visibility: 'private', tenantId: 'a' }),
      expect.objectContaining({ userId: 'user' }),
      'write'
    )
    expect(mocks.createIssue).toHaveBeenCalledWith(
      'org',
      'tpl',
      { title: 'Weekly check', projectId: 'prj', creatorUserId: 'user' },
      expect.objectContaining({
        permissions: ['issues.create'],
        autoAssignAgentWork: false,
      }),
      4
    )
    expect(mocks.schedules.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'schedule',
        tenantId: 'a',
        status: 'active',
        nextRunAt: due,
      },
      data: {
        nextRunAt: due + 604800n,
        lastRunAt: BigInt(now),
        lastIssueId: 'new-issue',
        retryAfter: 0n,
      },
    })
  })
  it('throws inside the Issue transaction if a parallel run advanced the due time or the owner paused it', async () => {
    mocks.schedules.updateMany.mockResolvedValueOnce({ count: 0 })
    expect(await drainIssueTemplateSchedules(1, now)).toMatchObject({
      skipped: 1,
      created: 0,
    })
    expect(mocks.schedules.updateMany).toHaveBeenCalledTimes(1)
  })
  it('suspends rather than creating when Issue permission, project write or template access has gone', async () => {
    mocks.access.mockResolvedValueOnce({ allowed: false })
    expect(await drainIssueTemplateSchedules(1, now)).toMatchObject({
      suspended: 1,
    })
    mocks.template.mockResolvedValueOnce(null)
    expect(await drainIssueTemplateSchedules(1, now)).toMatchObject({
      suspended: 1,
    })
    mocks.effective.mockResolvedValueOnce({ data: ['projects'], error: null })
    expect(await drainIssueTemplateSchedules(1, now)).toMatchObject({
      suspended: 1,
    })
    expect(mocks.createIssue).not.toHaveBeenCalled()
    expect(
      mocks.schedules.updateMany.mock.calls.map(
        ([args]) => args.data.suspendedReason
      )
    ).toEqual(['access-revoked', 'template-unavailable', 'access-revoked'])
  })
  it('leaves the due slot unchanged on a transient provider failure and backs off', async () => {
    mocks.directory.mockRejectedValueOnce(new Error('Provider down'))
    expect(await drainIssueTemplateSchedules(1, now)).toMatchObject({
      retried: 1,
      created: 0,
    })
    expect(mocks.schedules.updateMany.mock.calls[0][0].data).toEqual({
      retryAfter: BigInt(now + 300),
    })
    expect(mocks.createIssue).not.toHaveBeenCalled()
  })
  it('pauses on terminal Issue validation without advancing the schedule', async () => {
    mocks.createIssue.mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/invalid-request' },
    })
    expect(await drainIssueTemplateSchedules(1, now)).toMatchObject({
      suspended: 1,
    })
    expect(mocks.schedules.updateMany.mock.calls[0][0].data).toEqual({
      status: 'paused',
      suspendedReason: 'issue-rejected',
    })
  })
})
