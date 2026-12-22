import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenantFindUnique: vi.fn(),
  queryRaw: vi.fn(),
  projectFindMany: vi.fn(),
  projectFindFirst: vi.fn(),
  projectMemberFindFirst: vi.fn(),
  projectMemberFindMany: vi.fn(),
  projectTeamFindMany: vi.fn(),
  executionFindFirst: vi.fn(),
  executionFindMany: vi.fn(),
  executionReportFindFirst: vi.fn(),
  executionReportFindMany: vi.fn(),
  statusUpdateFindFirst: vi.fn(),
  statusUpdateFindMany: vi.fn(),
  statusUpdateCommentFindFirst: vi.fn(),
  discussionFindFirst: vi.fn(),
  discussionFindMany: vi.fn(),
  discussionPostFindFirst: vi.fn(),
  commentFindFirst: vi.fn(),
  briefFindFirst: vi.fn(),
  briefFindMany: vi.fn(),
  decisionFindFirst: vi.fn(),
  decisionFindMany: vi.fn(),
  goalFindMany: vi.fn(),
  docsPageFindMany: vi.fn(),
  runFindFirst: vi.fn(),
  runFindMany: vi.fn(),
  planFindMany: vi.fn(),
  releaseFindMany: vi.fn(),
  issueFindFirst: vi.fn(),
  issueFindMany: vi.fn(),
  notificationFindFirst: vi.fn(),
  notificationFindMany: vi.fn(),
  automationRuleFindFirst: vi.fn(),
  automationRuleFindMany: vi.fn(),
  automationRunFindMany: vi.fn(),
  repositoryChangedPathFindMany: vi.fn(),
  usageObservationFindMany: vi.fn(),
  agentLimitSnapshotFindMany: vi.fn(),
  delegationAccessRequestFindFirst: vi.fn(),
  delegationTokenFindFirst: vi.fn(),
  projectRepositoryFindMany: vi.fn(),
  gitHubWorkspaceInstallationFindMany: vi.fn(),
  gitHubRepositoryConnectionFindMany: vi.fn(),
  gitHubProjectConfigFindMany: vi.fn(),
  codePullRequestAggregate: vi.fn(),
  customModuleFindFirst: vi.fn(),
  customModuleFindMany: vi.fn(),
  customModuleRecordFindFirst: vi.fn(),
  customModuleRecordFindMany: vi.fn(),
  importJobFindFirst: vi.fn(),
  importJobFindMany: vi.fn(),
  captureFindFirst: vi.fn(),
  captureFindMany: vi.fn(),
  timeEntryFindFirst: vi.fn(),
  timeEntryFindMany: vi.fn(),
  timesheetFindFirst: vi.fn(),
  timesheetFindMany: vi.fn(),
  softwareEntityFindFirst: vi.fn(),
  projectDependencyFindMany: vi.fn(),
  reviewFindingFindFirst: vi.fn(),
  reviewFindingFindMany: vi.fn(),
  executionReviewFindMany: vi.fn(),
  cycleFindFirst: vi.fn(),
  cycleFindMany: vi.fn(),
  loadCoreTeamPeople: vi.fn(),
  resolveTeamFlags: vi.fn(),
  canReadTeamIssue: vi.fn(),
  canEditTeamIssue: vi.fn(),
  listReadableTeamIds: vi.fn(),
  resolveTenant: vi.fn(),
  resolveProject: vi.fn(),
  issuesList: vi.fn(),
  listExecutionReports: vi.fn(),
  listProjects: vi.fn(),
  listWorkflowStates: vi.fn(),
  listDecisionRefsForTarget: vi.fn(),
  listProjectDeps: vi.fn(),
  retrieveProjectRepo: vi.fn(),
}))

vi.mock('../../db/index.js', () => ({
  prisma: {
    $queryRaw: mocks.queryRaw,
    tenant: { findUnique: mocks.tenantFindUnique },
    project: {
      findMany: mocks.projectFindMany,
      findFirst: mocks.projectFindFirst,
    },
    projectMember: {
      findFirst: mocks.projectMemberFindFirst,
      findMany: mocks.projectMemberFindMany,
    },
    projectTeam: { findMany: mocks.projectTeamFindMany },
    execution: {
      findFirst: mocks.executionFindFirst,
      findMany: mocks.executionFindMany,
    },
    executionReport: {
      findFirst: mocks.executionReportFindFirst,
      findMany: mocks.executionReportFindMany,
    },
    statusUpdate: {
      findFirst: mocks.statusUpdateFindFirst,
      findMany: mocks.statusUpdateFindMany,
      count: vi.fn(async () => 1),
    },
    statusUpdateComment: {
      findFirst: mocks.statusUpdateCommentFindFirst,
      count: vi.fn(async () => 1),
    },
    discussion: {
      findFirst: mocks.discussionFindFirst,
      findMany: mocks.discussionFindMany,
    },
    discussionPost: {
      findFirst: mocks.discussionPostFindFirst,
      count: vi.fn(async () => 1),
    },
    comment: {
      findFirst: mocks.commentFindFirst,
      count: vi.fn(async () => 1),
    },
    brief: {
      findFirst: mocks.briefFindFirst,
      findMany: mocks.briefFindMany,
    },
    decision: {
      findFirst: mocks.decisionFindFirst,
      findMany: mocks.decisionFindMany,
    },
    goal: { findMany: mocks.goalFindMany },
    docsPage: { findMany: mocks.docsPageFindMany },
    run: {
      findFirst: mocks.runFindFirst,
      findMany: mocks.runFindMany,
    },
    plan: { findMany: mocks.planFindMany },
    release: { findMany: mocks.releaseFindMany },
    issue: {
      findFirst: mocks.issueFindFirst,
      findMany: mocks.issueFindMany,
    },
    notification: {
      findFirst: mocks.notificationFindFirst,
      findMany: mocks.notificationFindMany,
    },
    automationRule: {
      findFirst: mocks.automationRuleFindFirst,
      findMany: mocks.automationRuleFindMany,
    },
    automationRun: { findMany: mocks.automationRunFindMany },
    repositoryChangedPath: { findMany: mocks.repositoryChangedPathFindMany },
    usageObservation: { findMany: mocks.usageObservationFindMany },
    agentLimitSnapshot: { findMany: mocks.agentLimitSnapshotFindMany },
    delegationAccessRequest: {
      findFirst: mocks.delegationAccessRequestFindFirst,
    },
    delegationToken: { findFirst: mocks.delegationTokenFindFirst },
    projectRepository: { findMany: mocks.projectRepositoryFindMany },
    gitHubWorkspaceInstallation: {
      findMany: mocks.gitHubWorkspaceInstallationFindMany,
    },
    gitHubRepositoryConnection: {
      findMany: mocks.gitHubRepositoryConnectionFindMany,
    },
    gitHubProjectConfig: { findMany: mocks.gitHubProjectConfigFindMany },
    codePullRequest: { aggregate: mocks.codePullRequestAggregate },
    customModule: {
      findFirst: mocks.customModuleFindFirst,
      findMany: mocks.customModuleFindMany,
    },
    customModuleRecord: {
      findFirst: mocks.customModuleRecordFindFirst,
      findMany: mocks.customModuleRecordFindMany,
    },
    importJob: {
      findFirst: mocks.importJobFindFirst,
      findMany: mocks.importJobFindMany,
    },
    capture: {
      findFirst: mocks.captureFindFirst,
      findMany: mocks.captureFindMany,
    },
    timeEntry: {
      findFirst: mocks.timeEntryFindFirst,
      findMany: mocks.timeEntryFindMany,
    },
    timesheet: {
      findFirst: mocks.timesheetFindFirst,
      findMany: mocks.timesheetFindMany,
    },
    softwareEntity: { findFirst: mocks.softwareEntityFindFirst },
    projectDependency: { findMany: mocks.projectDependencyFindMany },
    reviewFinding: {
      findFirst: mocks.reviewFindingFindFirst,
      findMany: mocks.reviewFindingFindMany,
    },
    executionReview: { findMany: mocks.executionReviewFindMany },
    cycle: {
      findFirst: mocks.cycleFindFirst,
      findMany: mocks.cycleFindMany,
    },
    reaction: {
      findMany: vi.fn(async () => []),
      findFirst: vi.fn(async () => null),
      createMany: vi.fn(async () => ({ count: 1 })),
    },
  },
}))

vi.mock('../../platform/team-identity.js', () => ({
  loadCoreTeamPeople: mocks.loadCoreTeamPeople,
  resolveTeamFlags: mocks.resolveTeamFlags,
}))

vi.mock('../../modules/teams/index.js', () => ({
  canReadTeamIssue: mocks.canReadTeamIssue,
  canEditTeamIssue: mocks.canEditTeamIssue,
  listReadableTeamIds: mocks.listReadableTeamIds,
  TeamOperationError: class extends Error {
    constructor(public code: string) {
      super(code)
    }
  },
}))

vi.mock('../../modules/tenants/index.js', () => ({
  resolveTenant: mocks.resolveTenant,
}))

vi.mock('../../modules/projects/projects.repository.js', () => ({
  retrieve: mocks.retrieveProjectRepo,
}))

vi.mock('../../modules/projects/project-dependencies.repository.js', () => ({
  listDependenciesForProject: mocks.listProjectDeps,
}))

vi.mock('../../modules/delivery/delivery.decision-references.js', () => ({
  listForTarget: mocks.listDecisionRefsForTarget,
  listForDecision: vi.fn(),
  updateDecisionReferences: vi.fn(),
}))

vi.mock(
  '../../modules/delivery/delivery.service.js',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('../../modules/delivery/delivery.service.js')
      >()
    return {
      ...actual,
      resolveEnabledTenant: vi.fn(async () => ({
        data: { id: 'ten_1', organizationId: 'org_1' },
        error: null,
      })),
    }
  }
)

vi.mock('../../modules/issues/index.js', () => ({
  list: mocks.issuesList,
  resolveIssue: vi.fn(async () => null),
  create: vi.fn(async () => ({ data: { id: 'iss_new' }, error: null })),
}))

vi.mock('../../modules/projects/index.js', () => ({
  resolveProject: mocks.resolveProject,
  list: mocks.listProjects,
}))

vi.mock('../../modules/work-structure/index.js', () => ({
  listWorkflowStates: mocks.listWorkflowStates,
}))

vi.mock(
  '../../modules/delivery/delivery.report-service.js',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('../../modules/delivery/delivery.report-service.js')
      >()
    return {
      ...actual,
    }
  }
)

import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'
import * as reactionsController from '../../modules/reactions/reactions.controller.js'
import * as projectDepsService from '../../modules/projects/project-dependencies.service.js'
import * as softwareController from '../../modules/software/software.controller.js'
import * as codeOverview from '../../modules/code/code.overview.js'
import * as deliveryReportService from '../../modules/delivery/delivery.report-service.js'
import * as exportsService from '../../modules/exports/exports.service.js'
import { retrieveHomeDashboard } from '../../modules/home-dashboard/home-dashboard.service.js'
import * as automationController from '../../modules/automation/automation.controller.js'
import * as calendarController from '../../modules/calendar/calendar.controller.js'
import * as timeController from '../../modules/time/time.controller.js'
import * as initiativesController from '../../modules/initiatives/initiatives.controller.js'
import { attachOrganizationProjectScope } from '../../modules/software/project-access.js'

const ORG = 'org_1'
const TENANT = 'ten_1'
const PUB = {
  id: 'prj_pub',
  tenantId: TENANT,
  key: 'PUB',
  name: 'Public',
  visibility: 'organization',
}
const PRV = {
  id: 'prj_prv',
  tenantId: TENANT,
  key: 'PRV',
  name: 'Top Secret Private',
  visibility: 'private',
}

const MEMBER_PERSON = {
  membershipId: 'mem_member',
  userId: 'usr_member',
  organizationRole: 'staff',
  status: 'active',
  memberType: 'member' as const,
  projectsAccess: true,
  permissions: ['projects.view', 'projects.edit', 'issues.view'],
}
const GUEST_PERSON = {
  membershipId: 'mem_guest',
  userId: 'usr_guest',
  organizationRole: 'staff',
  status: 'active',
  memberType: 'guest' as const,
  projectsAccess: true,
  permissions: ['projects.view'],
}

function withMemberSession(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  res.locals.session = {
    userId: MEMBER_PERSON.userId,
    organizationId: ORG,
    membershipId: MEMBER_PERSON.membershipId,
    organizationRole: 'staff',
    memberType: 'member',
    permissions: ['projects.view', 'projects.edit', 'issues.view'],
    modules: [
      'projects',
      'issues',
      'delivery',
      'calendar',
      'time-tracking',
      'automation',
      'integrations',
    ],
  }
  next()
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.resolveTenant.mockResolvedValue({ id: TENANT, organizationId: ORG })
  mocks.tenantFindUnique.mockResolvedValue({ organizationId: ORG })
  mocks.loadCoreTeamPeople.mockResolvedValue([MEMBER_PERSON, GUEST_PERSON])
  mocks.resolveTeamFlags.mockResolvedValue(new Set())
  mocks.projectFindMany.mockResolvedValue([PUB, PRV])
  mocks.projectFindFirst.mockImplementation(
    async ({ where }: { where: { id?: string } }) =>
      where?.id === PRV.id ? PRV : where?.id === PUB.id ? PUB : null
  )
  mocks.resolveProject.mockImplementation(async (_t: string, ref: string) =>
    ref === PRV.id || ref === 'PRV'
      ? PRV
      : ref === PUB.id || ref === 'PUB'
        ? PUB
        : null
  )
  mocks.retrieveProjectRepo.mockImplementation(
    async (_t: string, ref: string) =>
      ref === PRV.id ? PRV : ref === PUB.id ? PUB : null
  )
  mocks.projectMemberFindFirst.mockResolvedValue(null)
  mocks.projectMemberFindMany.mockResolvedValue([])
  mocks.projectTeamFindMany.mockResolvedValue([])
  mocks.canReadTeamIssue.mockResolvedValue(false)
  mocks.canEditTeamIssue.mockResolvedValue(false)
  mocks.listReadableTeamIds.mockResolvedValue(['team_open'])
  mocks.issuesList.mockResolvedValue({
    data: { items: [], hasMore: false, totalCount: 0 },
    error: null,
  })
  mocks.listProjects.mockResolvedValue({
    data: { items: [], hasMore: false, totalCount: 0 },
    error: null,
  })
  mocks.listWorkflowStates.mockResolvedValue({
    data: [{ id: 'ws_1', category: 'backlog' }],
    error: null,
  })
  mocks.gitHubWorkspaceInstallationFindMany.mockResolvedValue([])
  mocks.gitHubRepositoryConnectionFindMany.mockResolvedValue([])
  mocks.gitHubProjectConfigFindMany.mockResolvedValue([])
  mocks.codePullRequestAggregate.mockResolvedValue({
    _max: { lastSyncedAt: null },
  })
  mocks.projectRepositoryFindMany.mockResolvedValue([])
  mocks.automationRuleFindMany.mockResolvedValue([])
  mocks.automationRunFindMany.mockResolvedValue([])
  mocks.statusUpdateFindFirst.mockResolvedValue(null)
  mocks.statusUpdateFindMany.mockResolvedValue([])
  mocks.statusUpdateCommentFindFirst.mockResolvedValue(null)
  mocks.discussionFindFirst.mockResolvedValue(null)
  mocks.discussionFindMany.mockResolvedValue([])
  mocks.discussionPostFindFirst.mockResolvedValue(null)
  mocks.briefFindMany.mockResolvedValue([])
  mocks.decisionFindMany.mockResolvedValue([])
  mocks.goalFindMany.mockResolvedValue([])
  mocks.docsPageFindMany.mockResolvedValue([])
  mocks.runFindMany.mockResolvedValue([])
  mocks.planFindMany.mockResolvedValue([])
  mocks.releaseFindMany.mockResolvedValue([])
  mocks.issueFindMany.mockResolvedValue([])
  mocks.commentFindFirst.mockResolvedValue(null)
})

describe('Review 11 route & service access regressions (Wave 2)', () => {
  it('B6: reactions blocks reading and toggling reactions on private project status_update and discussion_post', async () => {
    mocks.statusUpdateFindFirst.mockResolvedValue({
      id: 'sup_prv',
      subjectType: 'project',
      subjectId: PRV.id,
    })
    mocks.discussionPostFindFirst.mockResolvedValue({
      id: 'post_prv',
      discussion: { projectId: PRV.id },
    })

    const app = express()
    app.use(express.json())
    app.use(withMemberSession)
    app.get(
      '/v1/organizations/:organizationId/reactions',
      reactionsController.list
    )
    app.post(
      '/v1/organizations/:organizationId/reactions/toggle',
      reactionsController.toggle
    )

    const getUpdate = await request(app).get(
      `/v1/organizations/${ORG}/reactions?subjectType=status_update&subjectId=sup_prv`
    )
    expect(getUpdate.status).toBe(404)

    const togglePost = await request(app)
      .post(`/v1/organizations/${ORG}/reactions/toggle`)
      .send({
        subjectType: 'discussion_post',
        subjectId: 'post_prv',
        emoji: '👍',
      })
    expect(togglePost.status).toBe(404)
  })

  it('B12: GET /projects/:projectId/software-entities/:entityRef/decisions scopes entity to :projectId and filters hidden project decisions', async () => {
    mocks.softwareEntityFindFirst.mockResolvedValue(null)
    mocks.listDecisionRefsForTarget.mockResolvedValue({
      data: [
        {
          decision: {
            id: 'dec_pub',
            projectId: PUB.id,
            title: 'Public decision',
          },
          reference: { id: 'ref_1' },
        },
        {
          decision: {
            id: 'dec_prv',
            projectId: PRV.id,
            title: 'Private secret decision',
          },
          reference: { id: 'ref_2' },
        },
      ],
      error: null,
    })

    const app = express()
    app.use(withMemberSession)
    app.get(
      '/v1/organizations/:organizationId/projects/:projectId/software-entities/:entityRef/decisions',
      softwareController.decisions
    )

    // Cross-project entity ID not in PUB must 404 (not return PRV's decisions)
    const crossRes = await request(app).get(
      `/v1/organizations/${ORG}/projects/${PUB.id}/software-entities/swent_prv/decisions`
    )
    expect(crossRes.status).toBe(404)

    // Entity belonging to PUB must filter out decisions owned by hidden PRV
    mocks.softwareEntityFindFirst.mockResolvedValue({ id: 'swent_pub' })
    const ownRes = await request(app).get(
      `/v1/organizations/${ORG}/projects/${PUB.id}/software-entities/swent_pub/decisions`
    )
    expect(ownRes.status).toBe(200)
    expect(JSON.stringify(ownRes.body)).toContain('dec_pub')
    expect(JSON.stringify(ownRes.body)).not.toContain('dec_prv')
  })

  it('B13: project dependencies filter hidden private projects and enforce access on guests and attested service callers', async () => {
    mocks.listProjectDeps.mockResolvedValue({
      blockers: [
        {
          id: 'dep_1',
          tenantId: TENANT,
          projectId: PUB.id,
          blockedByProjectId: PRV.id,
          createdAt: 1n,
          project: PUB,
          blockedByProject: PRV,
        },
      ],
      blocking: [],
    })

    const memberActor = {
      kind: 'person' as const,
      userId: MEMBER_PERSON.userId,
      executionId: null,
      delegatedProjectId: null,
      organizationId: ORG,
    }
    const listRes = await projectDepsService.listDependencies(
      ORG,
      PUB.id,
      memberActor
    )
    expect(listRes.error).toBeNull()
    expect(listRes.data?.blockers).toEqual([])

    // Guest cannot read dependencies of PUB (organization-visible project)
    const guestActor = {
      kind: 'person' as const,
      userId: GUEST_PERSON.userId,
      executionId: null,
      delegatedProjectId: null,
      organizationId: ORG,
    }
    const guestRes = await projectDepsService.listDependencies(
      ORG,
      PUB.id,
      guestActor
    )
    expect(guestRes.error?.httpStatus).toBe(404)

    // Attested service caller (guest) cannot read PUB dependencies either
    const attestedGuestSvc = {
      kind: 'service' as const,
      userId: null,
      attestedUserId: GUEST_PERSON.userId,
      membershipId: GUEST_PERSON.membershipId,
      memberType: 'guest' as const,
      executionId: null,
      delegatedProjectId: null,
      organizationId: ORG,
    }
    const attestedRes = await projectDepsService.listDependencies(
      ORG,
      PUB.id,
      attestedGuestSvc
    )
    expect(attestedRes.error?.httpStatus).toBe(404)
  })

  it('B17a: notifications fail closed on status_update/brief/deleted-issue belonging to hidden PRV', async () => {
    mocks.notificationFindMany.mockResolvedValue([
      {
        id: 'not_deleted_issue',
        tenantId: TENANT,
        userId: MEMBER_PERSON.userId,
        kind: 'issue.assigned',
        title: 'Deleted private issue',
        subjectType: 'issue',
        subjectId: 'iss_deleted_prv',
        readAt: null,
        createdAt: 1n,
      },
      {
        id: 'not_brief_prv',
        tenantId: TENANT,
        userId: MEMBER_PERSON.userId,
        kind: 'brief.ready',
        title: 'Private brief',
        subjectType: 'brief',
        subjectId: 'brf_prv',
        readAt: null,
        createdAt: 2n,
      },
      {
        id: 'not_status_prv',
        tenantId: TENANT,
        userId: MEMBER_PERSON.userId,
        kind: 'status_update.published',
        title: 'Private status update',
        subjectType: 'status_update',
        subjectId: 'sup_prv',
        readAt: null,
        createdAt: 3n,
      },
    ])
    mocks.briefFindMany.mockResolvedValue([
      { id: 'brf_prv', run: { projectId: PRV.id }, phase: null },
    ])
    mocks.statusUpdateFindMany.mockResolvedValue([
      { id: 'sup_prv', subjectType: 'project', subjectId: PRV.id },
    ])
    // iss_deleted_prv does NOT exist in issueFindMany -> deleted private issue must fail closed!
    mocks.issueFindMany.mockResolvedValue([])

    const app = express()
    app.use(withMemberSession)
    app.get(
      '/v1/organizations/:organizationId/notifications',
      attachOrganizationProjectScope(),
      automationController.listNotifications
    )

    const res = await request(app).get(
      `/v1/organizations/${ORG}/notifications?userId=${MEMBER_PERSON.userId}`
    )
    expect(res.status).toBe(200)
    expect(res.body.data.data).toEqual([])
  })

  it('B17c: code/overview and shadow-results omit private projects when scoped', async () => {
    mocks.projectRepositoryFindMany.mockResolvedValue([
      {
        repositoryId: 'repo_1',
        project: { id: PRV.id, name: PRV.name, teams: [] },
      },
      {
        repositoryId: 'repo_1',
        project: { id: PUB.id, name: PUB.name, teams: [] },
      },
    ])
    mocks.gitHubProjectConfigFindMany.mockResolvedValue([
      { id: 'cfg_prv', tenantId: TENANT, projectId: PRV.id, mode: 'active' },
    ])
    mocks.automationRuleFindMany.mockResolvedValue([
      {
        id: 'rule_prv',
        tenantId: TENANT,
        projectId: PRV.id,
        teamId: null,
        name: 'Private rule',
        trigger: 'development.pull-request.opened',
        mode: 'shadow',
        priority: 1,
        enabled: true,
        developmentConditions: null,
        actions: [],
      },
    ])
    mocks.automationRunFindMany.mockResolvedValue([
      {
        id: 'arun_prv',
        ruleId: 'rule_prv',
        issueId: 'iss_prv',
        selectedReason: 'match',
        skipReason: null,
        createdAt: 1n,
        rule: {
          name: 'Private rule',
          trigger: 'development.pull-request.opened',
          projectId: PRV.id,
        },
      },
    ])
    mocks.issueFindMany.mockResolvedValue([
      { id: 'iss_prv', projectId: PRV.id },
    ])

    const scope = {
      unrestricted: false,
      readableIds: new Set([PUB.id]),
      writableIds: new Set([PUB.id]),
      hiddenIds: [PRV.id],
    }

    const overviewRes = await codeOverview.getGitHubOverview(ORG, scope)
    expect(overviewRes.error).toBeNull()
    expect(JSON.stringify(overviewRes.data)).not.toContain(PRV.id)
    expect(JSON.stringify(overviewRes.data)).not.toContain(PRV.name)

    const shadowRes = await codeOverview.listShadowResults(ORG, scope)
    expect(shadowRes.error).toBeNull()
    expect(JSON.stringify(shadowRes.data)).not.toContain('iss_prv')
    expect(JSON.stringify(shadowRes.data)).not.toContain('rule_prv')
  })

  it('S2: listExecutionReports returns 404 when starting_after cursor belongs to a hidden project (no existence oracle)', async () => {
    mocks.executionReportFindFirst.mockResolvedValue({
      id: 'rep_prv',
      tenantId: TENANT,
      execution: { run: { projectId: PRV.id } },
    })

    const res = await deliveryReportService.listExecutionReports(
      ORG,
      { limit: 20, starting_after: 'rep_prv' },
      [PUB.id]
    )
    expect(res.error).not.toBeNull()
    expect(res.error?.code).toBe('projects/execution-report-not-found')
  })

  it('S3: buildWorkItemsCsv passes readableTeamIds and blocks guest-launched agent from unassigned issues', async () => {
    const scope = {
      unrestricted: false,
      readableIds: new Set([PUB.id]),
      writableIds: new Set([PUB.id]),
      hiddenIds: [PRV.id],
    }
    const guestAgent = {
      kind: 'agent' as const,
      userId: null,
      executionId: 'agex_g',
      delegatedProjectId: null,
      organizationId: ORG,
      launcher: {
        kind: 'service' as const,
        userId: null,
        attestedUserId: GUEST_PERSON.userId,
        membershipId: GUEST_PERSON.membershipId,
        memberType: 'guest' as const,
        executionId: null,
        delegatedProjectId: null,
        organizationId: ORG,
        teamPrincipal: {
          kind: 'human' as const,
          tenantId: TENANT,
          membershipId: GUEST_PERSON.membershipId,
          activeMembership: true,
          activeAppAssignment: true,
          memberType: 'guest' as const,
          permissions: [],
        },
      },
    }

    await exportsService.buildWorkItemsCsv(
      ORG,
      {},
      { scope, actor: guestAgent }
    )
    const [, , teamIds, idScope] = mocks.issuesList.mock.calls[0] ?? []
    expect(teamIds).toEqual(['team_open'])
    expect(idScope).toMatchObject({
      readableProjectIds: [PUB.id],
      allowUnassignedWorkspace: false,
    })

    // The home dashboard reads the same issues with the same Team filter.
    mocks.issuesList.mockClear()
    mocks.queryRaw.mockResolvedValue([
      { counts: { total: 0, agents: 0, people: 0 }, issues: [] },
    ])
    mocks.listWorkflowStates.mockResolvedValue({
      data: [{ id: 'wfs_todo', key: 'todo', category: 'unstarted' }],
      error: null,
    })
    await retrieveHomeDashboard(
      ORG,
      { assigneeUserId: GUEST_PERSON.userId },
      ['issues'],
      { scope, actor: guestAgent }
    )
    expect(mocks.issuesList).toHaveBeenCalledTimes(2)
    for (const [, , teamIds, issueScope] of mocks.issuesList.mock.calls) {
      expect(teamIds).toEqual(['team_open'])
      expect(issueScope).toMatchObject({
        readableProjectIds: [PUB.id],
        allowUnassignedWorkspace: false,
      })
    }
    // The recently completed feed is its own query with the same filters.
    expect(mocks.queryRaw).toHaveBeenCalledTimes(1)
    expect(mocks.queryRaw.mock.calls[0]![0].values).toEqual(
      expect.arrayContaining([TENANT, 'team_open', PUB.id])
    )
  })

  it('S6: inline controller resolveProjectActor calls return 503 on SessionIdentityUnavailable (not 500)', async () => {
    mocks.loadCoreTeamPeople.mockRejectedValue(new SessionIdentityUnavailable())

    const app = express()
    app.use(express.json())
    app.use((_req, res, next) => {
      // Session without direct membershipId/role forces Core directory lookup -> throws SessionIdentityUnavailable
      res.locals.session = {
        userId: MEMBER_PERSON.userId,
        organizationId: ORG,
        permissions: ['projects.edit'],
        modules: ['projects', 'calendar', 'time-tracking'],
      }
      next()
    })
    app.post(
      '/v1/organizations/:organizationId/events',
      calendarController.createEvent
    )
    app.post(
      '/v1/organizations/:organizationId/time-entries',
      timeController.createTimeEntry
    )
    app.post(
      '/v1/organizations/:organizationId/initiatives/:initiativeId/projects',
      initiativesController.attachProject
    )

    const eventRes = await request(app)
      .post(`/v1/organizations/${ORG}/events`)
      .send({
        projectId: PUB.id,
        title: 'Standup',
        startsAt: 1700000000,
        endsAt: 1700003600,
        createdBy: MEMBER_PERSON.userId,
      })
    expect(eventRes.status).toBe(503)

    const timeRes = await request(app)
      .post(`/v1/organizations/${ORG}/time-entries`)
      .send({
        projectId: PUB.id,
        userId: MEMBER_PERSON.userId,
        startedAt: 1700000000,
        endedAt: 1700003600,
      })
    expect(timeRes.status).toBe(503)

    const initRes = await request(app)
      .post(`/v1/organizations/${ORG}/initiatives/ini_1/projects`)
      .send({ projectId: PUB.id })
    expect(initRes.status).toBe(503)
  })
})
