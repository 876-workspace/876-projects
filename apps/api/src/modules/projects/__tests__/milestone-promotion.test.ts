import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PromotionPlanInput } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  teamIds: vi.fn(),
  scope: vi.fn(),
  create: vi.fn(),
  move: vi.fn(),
  source: vi.fn(),
  issues: vi.fn(),
  lookup: vi.fn(),
  readProject: vi.fn(),
  record: vi.fn(),
  lock: vi.fn(),
  findIssue: vi.fn(),
  track: vi.fn(),
  lookupProject: vi.fn(),
  lockMoves: vi.fn(),
  linkList: vi.fn(),
  teamEdit: vi.fn(),
}))
vi.mock('../../../db/index.js', () => ({
  prisma: { initiativeProject: { findMany: mocks.linkList } },
}))
vi.mock('../../software/project-access.js', () => ({
  evaluateProjectAccess: mocks.access,
  getAccessibleProjectScope: mocks.scope,
  readableTeamIdsFor: mocks.teamIds,
  effectiveTeamPrincipal: () => ({ membershipId: 'm1' }),
  isEffectiveAdmin: () => false,
}))
vi.mock('../../teams/index.js', () => ({ canEditTeamIssue: mocks.teamEdit }))
vi.mock('../../issues/issues.service.js', () => ({ update: mocks.move }))
vi.mock('../projects.service.js', () => ({ create: mocks.create }))
vi.mock('../milestone-promotion.repository.js', () => ({
  source: mocks.source,
  candidates: mocks.issues,
  lookupPromotion: mocks.lookup,
  readProject: mocks.readProject,
  recordPromotion: mocks.record,
  lockPromotionSource: mocks.lock,
  findIssue: mocks.findIssue,
  trackMove: mocks.track,
  lookupPromotionForProject: mocks.lookupProject,
  lockPromotionMoveProjects: mocks.lockMoves,
}))

const service = await import('../milestone-promotion.service.js')
const viewer = {
  tenantId: 'tenant_1',
  organizationId: 'org_1',
  userId: 'usr_1',
  canMoveIssues: true,
  actor: {
    kind: 'person' as const,
    userId: 'usr_1',
    delegatedProjectId: null,
    executionId: null,
  },
}
const team = {
  id: 'team_1',
  name: 'Team A',
  status: 'active',
  accessMode: 'open',
}
const project = {
  id: 'prj_source',
  key: 'SOURCE',
  name: 'Source project',
  tenantId: 'tenant_1',
  visibility: 'private',
  archivedAt: null,
  revision: 3,
  teams: [{ team }],
  initiativeLinks: [
    {
      initiative: {
        id: 'ini_1',
        name: 'Roadmap',
        archivedAt: null,
        leadTeamId: 'team_1',
      },
    },
  ],
}
const target = {
  id: 'prj_new',
  key: 'NEW',
  name: 'New project',
  tenantId: 'tenant_1',
  visibility: 'private',
  teams: [{ teamId: 'team_1' }],
}
const goal = {
  id: 'ms_1',
  name: 'Milestone',
  key: 'MS-1',
  summary: 'Approved summary',
  startDate: 100n,
  targetDate: 200n,
  updatedAt: 87n,
  projectId: project.id,
  project,
}
const issue = {
  id: 'iss_1',
  revision: 4,
  identifier: 'SOURCE-1',
  title: 'Reviewed work',
  status: 'todo',
  teamId: 'team_1',
  projectId: project.id,
  goalId: goal.id,
  deletedAt: null,
  archivedAt: null,
  _count: { children: 0, sourceRelations: 1, targetRelations: 0 },
  parentIssueId: null,
  clientVisible: false,
}
const move = {
  issueId: issue.id,
  originalIdentifier: issue.identifier,
  currentIdentifier: null,
  reviewedRevision: issue.revision,
  status: 'pending',
  note: null,
}
const receipt = { goalId: goal.id, projectId: target.id, moves: [move] }
function values(snapshot: string): PromotionPlanInput {
  return {
    snapshot,
    name: target.name,
    key: target.key,
    description: goal.summary,
    startDate: 100,
    targetDate: 200,
    selectedIssueIds: [issue.id],
    initiativeIds: ['ini_1'],
  }
}
async function input() {
  const preview = await service.previewMilestonePromotion(viewer, goal.id)
  return values(preview.data!.snapshot)
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({ allowed: true })
  mocks.teamIds.mockResolvedValue(['team_1'])
  mocks.scope.mockResolvedValue({
    unrestricted: false,
    readableIds: new Set(['prj_source']),
  })
  mocks.linkList.mockResolvedValue([
    { initiativeId: 'ini_1', projectId: 'prj_source' },
  ])
  mocks.teamEdit.mockResolvedValue(true)
  mocks.source.mockResolvedValue(goal)
  mocks.issues.mockResolvedValue([issue])
  mocks.lookup.mockResolvedValue(null)
  mocks.readProject.mockResolvedValue(target)
  mocks.findIssue.mockResolvedValue(issue)
  mocks.move.mockResolvedValue({
    data: { id: issue.id, identifier: 'NEW-1' },
    error: null,
  })
  mocks.create.mockImplementation(async (_org, _body, _actor, callback) => {
    await callback('tx', target.id)
    mocks.lookup.mockResolvedValue(receipt)
    return { data: target, error: null }
  })
  mocks.track.mockImplementation(async (_tid, _gid, _id, result) => {
    mocks.lookup.mockResolvedValue({
      ...receipt,
      moves: [{ ...move, ...result }],
    })
  })
})

describe('milestone to Project promotion', () => {
  it('previews without writing, and reports blocked lineage and portal exposure', async () => {
    mocks.issues.mockResolvedValue([
      issue,
      { ...issue, id: 'child', parentIssueId: 'parent' },
      { ...issue, id: 'portal', clientVisible: true },
    ])
    const result = await service.previewMilestonePromotion(viewer, goal.id)
    expect(result.data).toMatchObject({
      visibility: 'private',
      description: 'Approved summary',
      team: { id: 'team_1' },
      initiatives: [{ id: 'ini_1', name: 'Roadmap' }],
      issues: [
        { related: true, reason: null },
        { reason: expect.stringContaining('parent') },
        { reason: expect.stringContaining('portal') },
      ],
    })
    expect(mocks.create).not.toHaveBeenCalled()
    expect(mocks.move).not.toHaveBeenCalled()
  })
  it('rejects a denied source or a stale/mismatched review without writing', async () => {
    mocks.access.mockResolvedValueOnce({ allowed: false })
    expect(
      (await service.applyMilestonePromotion(viewer, goal.id, values('stale')))
        .error?.code
    ).toBe('projects/goal-not-found')
    expect(
      (await service.applyMilestonePromotion(viewer, goal.id, values('stale')))
        .error?.code
    ).toBe('projects/milestone-promotion-conflict')
    const reviewed = await input()
    expect(
      (
        await service.applyMilestonePromotion(viewer, goal.id, {
          ...reviewed,
          initiativeIds: ['unreadable'],
        })
      ).error?.code
    ).toBe('projects/milestone-promotion-conflict')
    expect(mocks.create).not.toHaveBeenCalled()
    expect(mocks.move).not.toHaveBeenCalled()
  })
  it('creates one private destination and records the approved plan in the same transaction', async () => {
    const approved = await input()
    const result = await service.applyMilestonePromotion(
      viewer,
      goal.id,
      approved
    )
    expect(result.data?.project.id).toBe(target.id)
    expect(mocks.create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        visibility: 'private',
        leadTeamId: 'team_1',
        key: target.key,
      }),
      expect.objectContaining({ userId: 'usr_1' }),
      expect.any(Function)
    )
    expect(mocks.record).toHaveBeenCalledWith(
      'tx',
      expect.objectContaining({
        goalId: goal.id,
        projectId: target.id,
        sourceProjectId: project.id,
        initiativeIds: ['ini_1'],
        selected: [
          expect.objectContaining({ id: issue.id, revision: issue.revision }),
        ],
      })
    )
    expect(mocks.move).toHaveBeenCalledWith(
      'org_1',
      issue.id,
      { projectId: target.id, expectedRevision: 4 },
      expect.objectContaining({ beforeLockedMutation: expect.any(Function) })
    )
    await service.applyMilestonePromotion(viewer, goal.id, approved)
    expect(mocks.create).toHaveBeenCalledTimes(1)
    expect(mocks.move).toHaveBeenCalledTimes(1)
  })
  it('does not widen access on a retry after a private Project was made public', async () => {
    mocks.lookup.mockResolvedValue(receipt)
    mocks.readProject.mockResolvedValue({
      ...target,
      visibility: 'organization',
    })
    expect(
      (await service.retryMilestonePromotionMoves(viewer, goal.id)).error?.code
    ).toBe('projects/milestone-promotion-conflict')
    expect(mocks.move).not.toHaveBeenCalled()
  })
  it('rechecks the target scope inside the Issue write transaction', async () => {
    mocks.lookup.mockResolvedValue(receipt)
    mocks.readProject.mockImplementation(async (_tenant, id, tx) => {
      if (!tx) return target
      if (id === project.id)
        return { ...project, teams: [{ teamId: 'team_1' }] }
      return { ...target, visibility: 'organization' }
    })
    mocks.move.mockImplementation(
      async (_organizationId, _issueId, _patch, context) => ({
        data: null,
        error: await context.beforeLockedMutation('tx', issue),
      })
    )
    const result = await service.retryMilestonePromotionMoves(viewer, goal.id)
    expect(result.data?.issues[0]?.status).toBe('blocked')
    expect(mocks.lockMoves).toHaveBeenCalledWith('tx', 'tenant_1', [
      'prj_source',
      'prj_new',
    ])
    expect(mocks.track).toHaveBeenCalledWith(
      'tenant_1',
      goal.id,
      issue.id,
      expect.objectContaining({
        status: 'blocked',
        note: expect.stringContaining('changed'),
      })
    )
  })
  it('does not move an Issue twice if the move committed but saving its receipt was interrupted', async () => {
    mocks.lookup.mockResolvedValue(receipt)
    mocks.findIssue.mockResolvedValue({
      ...issue,
      projectId: target.id,
      goalId: null,
      identifier: 'NEW-1',
    })
    const result = await service.retryMilestonePromotionMoves(viewer, goal.id)
    expect(result.data?.issues[0]).toMatchObject({
      originalIdentifier: 'SOURCE-1',
      currentIdentifier: 'NEW-1',
      status: 'moved',
    })
    expect(mocks.move).not.toHaveBeenCalled()
  })
})
