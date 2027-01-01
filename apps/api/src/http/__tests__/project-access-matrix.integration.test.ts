import { randomUUID } from 'node:crypto'
import express from 'express'
import request from 'supertest'
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { SERVICE_TOKEN_HEADER } from '@876/projects/shared/core/service-auth/claims'

import { disconnectDb, prisma } from '../../db/index.js'
import { createApp } from '../../application.js'
import { buildRoutes } from '../routes.js'
import { setServiceAuthenticatorForTests } from '../scoped-auth.js'
import { generateId } from '../../platform/ids.js'
import { providers, setProvidersForTest } from '../../providers/index.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../test/fake-service-auth.js'
import { liveCursor } from '../../modules/agent-sessions/live-record.mapper.js'
import * as delegationService from '../../modules/delivery/delivery.delegation-service.js'
import * as issuesService from '../../modules/issues/issues.service.js'
import { getError } from '../errors.js'
import * as agentSessionsService from '../../modules/agent-sessions/agent-session.service.js'
import * as projectsService from '../../modules/projects/projects.service.js'
import { seedPreset as seedWorkStructurePreset } from '../../modules/work-structure/work-structure.service.js'

/** A cursor older than the fixture's writes, built at each request. */
const liveCursorNow = () => liveCursor(Math.floor(Date.now() / 1000) - 600)

type ExtractedRoute = {
  method: string
  path: string
}

/**
 * Introspects Express 5 `buildRoutes()` to enumerate every mounted route so
 * the access matrix is generated directly from the live route list.
 */
function extractMountedRoutes(): ExtractedRoute[] {
  const proto = express.Router.prototype as unknown as {
    use: (...args: unknown[]) => unknown
  }
  const origUse = proto.use
  const mountPaths = new WeakMap<object, string>()

  proto.use = function patchedUse(
    this: { stack: object[] },
    ...args: unknown[]
  ) {
    const before = this.stack.length
    const result = origUse.apply(this, args)
    const first = args[0]
    if (typeof first === 'string') {
      for (let i = before; i < this.stack.length; i += 1) {
        const layer = this.stack[i]
        if (layer && typeof layer === 'object') mountPaths.set(layer, first)
      }
    }
    return result
  }

  let root: express.Router
  try {
    root = buildRoutes()
  } finally {
    proto.use = origUse
  }

  const routes: ExtractedRoute[] = []
  const join = (prefix: string, next: string) => {
    const a = prefix.replace(/\/+$/, '')
    const b = next.startsWith('/') ? next : `/${next}`
    const merged = `${a}${b === '/' ? '' : b}`
    return merged || '/'
  }

  function walk(
    stack: Array<{
      route?: { path: string | string[]; methods: Record<string, boolean> }
      handle?: { stack?: unknown[] }
    }>,
    prefix: string
  ) {
    for (const layer of stack) {
      if (layer.route) {
        const paths = Array.isArray(layer.route.path)
          ? layer.route.path
          : [layer.route.path]
        for (const routePath of paths) {
          for (const [method, active] of Object.entries(layer.route.methods)) {
            if (!active) continue
            routes.push({
              method: method.toUpperCase(),
              path: join(prefix, routePath),
            })
          }
        }
      } else if (layer.handle && Array.isArray(layer.handle.stack)) {
        const mount = mountPaths.get(layer) ?? ''
        const nextPrefix = mount ? join(prefix, mount) : prefix
        walk(layer.handle.stack as typeof stack, nextPrefix)
      }
    }
  }

  walk((root as unknown as { stack: Parameters<typeof walk>[0] }).stack, '')
  return routes
}

/**
 * Organization-level GET routes that intentionally read org-wide configuration,
 * operator telemetry, or non-project primitives (not scoped to one project).
 * Every GET route under `/v1/organizations/:organizationId` MUST either be
 * exercised in the project-access matrix OR explicitly justified here.
 */
const NON_PROJECT_ORG_GET_ROUTES = new Set<string>([
  // Team settings, organization navigation, intake and announcements.
  '/v1/organizations/:organizationId/teams/:teamId/issue-auto-close',
  '/v1/organizations/:organizationId/teams/:teamId/issue-retention',
  '/v1/organizations/:organizationId/app-frame',
  '/v1/organizations/:organizationId/issue-intake',
  '/v1/organizations/:organizationId/issue-intake/:formId',
  '/v1/organizations/:organizationId/announcements/visible',
  '/v1/organizations/:organizationId/announcements',
  // Organization feeds, delivery queues and catalog metadata.
  '/v1/organizations/:organizationId/projects/activity',
  '/v1/organizations/:organizationId/projects/neighbours',
  '/v1/organizations/:organizationId/issues/neighbours',
  '/v1/organizations/:organizationId/members',
  '/v1/organizations/:organizationId/delivery/machines/:machineId/open-sessions',
  '/v1/organizations/:organizationId/delivery/execution-requests',
  '/v1/organizations/:organizationId/delivery/execution-requests/queue',
  '/v1/organizations/:organizationId/delivery/release-queues',
  '/v1/organizations/:organizationId/delivery/runs/neighbours',
  '/v1/organizations/:organizationId/metrics/definitions',
  '/v1/organizations/:organizationId/suggestions/next-issues',
  '/v1/organizations/:organizationId/delivery/agent-sessions/live',
  '/v1/organizations/:organizationId/delivery/issue-claims/index',
  '/v1/organizations/:organizationId/delivery/issue-claims',
  '/v1/organizations/:organizationId/delivery/ai-catalog/search',
  '/v1/organizations/:organizationId/delivery/ai-catalog/families',
  '/v1/organizations/:organizationId/delivery/ai-catalog/families/:key',
  '/v1/organizations/:organizationId/delivery/ai-catalog/developers',
  '/v1/organizations/:organizationId/delivery/ai-catalog/developers/:key',
  '/v1/organizations/:organizationId/delivery/ai-catalog/sync-status',
  '/v1/organizations/:organizationId/delivery/ai-catalog/deprecations',
  '/v1/organizations/:organizationId/delivery/ai-catalog/model-prices',
  '/v1/organizations/:organizationId/delivery/ai-catalog/models/:key/prices',
  '/v1/organizations/:organizationId/goals/all/neighbours',
  // Module settings and organization-wide document policy.
  '/v1/organizations/:organizationId/custom-modules/:moduleId/intake-form/settings',
  '/v1/organizations/:organizationId/custom-modules/:moduleId/intake-form',
  '/v1/organizations/:organizationId/custom-modules/:moduleId/records/:recordId/automation-buttons',
  '/v1/organizations/:organizationId/docs/policy',
  // Customer and delivery library resources have their own record identifiers.
  '/v1/organizations/:organizationId/x/customers/customers/:customerId',
  '/v1/organizations/:organizationId/x/customers/customer-links',
  '/v1/organizations/:organizationId/x/customers/engagements/:engagementId',
  '/v1/organizations/:organizationId/x/customers/engagements/:engagementId/close-readiness',
  '/v1/organizations/:organizationId/x/customers/engagements/:engagementId/projects',
  '/v1/organizations/:organizationId/x/customers/requests/:requestId',
  '/v1/organizations/:organizationId/x/customers/engagements/:engagementId/requests',
  '/v1/organizations/:organizationId/x/customers/engagements/:engagementId/baselines',
  '/v1/organizations/:organizationId/x/customers/change-orders',
  '/v1/organizations/:organizationId/x/customers/engagements/:engagementId/change-orders',
  '/v1/organizations/:organizationId/x/customers/change-orders/:changeOrderId',
  '/v1/organizations/:organizationId/x/customers/issues/:issueId/delegation-authorization',
  '/v1/organizations/:organizationId/x/customers/approvals/:approvalId',
  '/v1/organizations/:organizationId/x/customers/agreements/:agreementId',
  '/v1/organizations/:organizationId/x/customers/deliverables',
  '/v1/organizations/:organizationId/x/customers/engagements/:engagementId/deliverables',
  '/v1/organizations/:organizationId/x/customers/deliverables/:deliverableId',
  '/v1/organizations/:organizationId/x/customers/document-register/:entryId',
  '/v1/organizations/:organizationId/x/customers/requests/:requestId/triage-context',
  '/v1/organizations/:organizationId/x/customers/change-orders/:changeOrderId/estimate-context',
  '/v1/organizations/:organizationId/x/customers/engagements/:engagementId/handover',
  '/v1/organizations/:organizationId/x/customers/engagements/:engagementId/renewals',
  '/v1/organizations/:organizationId/x/customers/engagements/:engagementId/changelog',
  '/v1/organizations/:organizationId/x/customers/contact-access',
  '/v1/organizations/:organizationId/x/delivery-library/catalog',
  '/v1/organizations/:organizationId/x/delivery-library/offerings',
  '/v1/organizations/:organizationId/x/delivery-library/offerings/:id',
  '/v1/organizations/:organizationId/x/delivery-library/capabilities',
  '/v1/organizations/:organizationId/x/delivery-library/capabilities/:id',
  '/v1/organizations/:organizationId/x/delivery-library/selections',
  '/v1/organizations/:organizationId/x/delivery-library/selections/:id',
  '/v1/organizations/:organizationId/x/delivery-library/selections/:id/preview',
  '/v1/organizations/:organizationId/x/delivery-library/resources',
  '/v1/organizations/:organizationId/module-state',
  '/v1/organizations/:organizationId/preferences',
  '/v1/organizations/:organizationId/reports/definitions',
  '/v1/organizations/:organizationId/work-item-types',
  '/v1/organizations/:organizationId/work-item-types/:id',
  '/v1/organizations/:organizationId/workflow-states',
  '/v1/organizations/:organizationId/workflow-states/:id',
  '/v1/organizations/:organizationId/labels',
  // Labels belong to the organization, never to a Project.
  '/v1/organizations/:organizationId/labels/counts',
  '/v1/organizations/:organizationId/labels/view-fields',
  '/v1/organizations/:organizationId/labels/:id',
  '/v1/organizations/:organizationId/presets',
  '/v1/organizations/:organizationId/custom-fields',
  '/v1/organizations/:organizationId/custom-fields/:id',
  '/v1/organizations/:organizationId/goal-custom-fields',
  '/v1/organizations/:organizationId/project-custom-fields',
  '/v1/organizations/:organizationId/layouts',
  '/v1/organizations/:organizationId/layouts/:id',
  '/v1/organizations/:organizationId/custom-modules/:moduleId/fields',
  '/v1/organizations/:organizationId/project-templates',
  '/v1/organizations/:organizationId/project-templates/:id',
  '/v1/organizations/:organizationId/issue-templates',
  '/v1/organizations/:organizationId/issue-templates/:id',
  '/v1/organizations/:organizationId/workflows',
  '/v1/organizations/:organizationId/workflows/:id',
  '/v1/organizations/:organizationId/notification-preferences',
  '/v1/organizations/:organizationId/views',
  '/v1/organizations/:organizationId/views/:viewId',
  '/v1/organizations/:organizationId/capacity',
  '/v1/organizations/:organizationId/timesheets/:timesheetId/events',
  '/v1/organizations/:organizationId/reminders',
  '/v1/organizations/:organizationId/reminders/due',
  '/v1/organizations/:organizationId/teams',
  // Teams have an access rule of their own (visibleTeamsWhere).
  '/v1/organizations/:organizationId/teams/counts',
  '/v1/organizations/:organizationId/teams/view-fields',
  // Saved views hold filters, not records, and follow their own sharing rule.
  '/v1/organizations/:organizationId/list-views',
  '/v1/organizations/:organizationId/list-views/:viewId',
  // One Project's lists: `project` is a query field, and a hidden one answers
  // 404 in planning-lists.integration.test.ts.
  '/v1/organizations/:organizationId/task-lists',
  '/v1/organizations/:organizationId/task-lists/counts',
  '/v1/organizations/:organizationId/task-lists/view-fields',
  // The same, in delivery-lists.integration.test.ts.
  ...[
    'delivery/plans',
    'delivery/decisions',
    'delivery/verifications',
    'releases',
  ].flatMap((list) =>
    ['', '/counts', '/view-fields'].map(
      (part) => `/v1/organizations/:organizationId/${list}${part}`
    )
  ),
  // Rows of hidden and private projects stay out of these in
  // customer-lists.integration.test.ts and intake-lists.integration.test.ts.
  ...[
    'x/customers/customers',
    'x/customers/engagements',
    'x/customers/requests',
    'x/customers/approvals',
    'x/customers/agreements',
    'x/customers/document-register',
    'x/customers/renewals',
    'time-entries',
    'timesheets',
    'triage',
    'captures',
    'notifications',
    'custom-module-records/:moduleKey',
  ].flatMap((list) =>
    ['', '/counts', '/view-fields'].map(
      (part) => `/v1/organizations/:organizationId/${list}${part}`
    )
  ),
  // People, and what an organization's webhooks were sent, belong to no
  // project. A rule's runs follow its project, checked below.
  ...['workspace-users', 'webhook-deliveries', 'automation-runs'].flatMap(
    (list) =>
      ['', '/counts', '/view-fields'].map(
        (part) => `/v1/organizations/:organizationId/${list}${part}`
      )
  ),
  // The model catalogue belongs to no project.
  '/v1/organizations/:organizationId/delivery/ai-models',
  '/v1/organizations/:organizationId/delivery/ai-models/counts',
  '/v1/organizations/:organizationId/delivery/ai-models/view-fields',
  '/v1/organizations/:organizationId/teams/entitlements',
  '/v1/organizations/:organizationId/teams/:teamId',
  '/v1/organizations/:organizationId/teams/:teamId/members',
  '/v1/organizations/:organizationId/teams/:teamId/projects',
  '/v1/organizations/:organizationId/teams/:teamId/group-bindings',
  '/v1/organizations/:organizationId/teams/:teamId/cycle-policy',
  '/v1/organizations/:organizationId/teams/:teamId/cycles',
  '/v1/organizations/:organizationId/teams/:teamId/triage-policy',
  '/v1/organizations/:organizationId/teams/:teamId/triage',
  '/v1/organizations/:organizationId/docs/teamspaces',
  '/v1/organizations/:organizationId/docs/teamspaces/:teamspaceId',
  '/v1/organizations/:organizationId/docs/teamspaces/:teamspaceId/pages',
  '/v1/organizations/:organizationId/docs/teamspaces/:teamspaceId/members',
  '/v1/organizations/:organizationId/docs/teamspaces/:teamspaceId/team-bindings',
  '/v1/organizations/:organizationId/docs/teamspaces/:teamspaceId/group-bindings',
  '/v1/organizations/:organizationId/initiatives',
  '/v1/organizations/:organizationId/initiatives/:initiativeId',
  '/v1/organizations/:organizationId/initiatives/:initiativeId/children',
  '/v1/organizations/:organizationId/initiatives/:initiativeId/activity',
  '/v1/organizations/:organizationId/initiatives/:initiativeId/labels',
  '/v1/organizations/:organizationId/initiatives/:projectId/updates',
  '/v1/organizations/:organizationId/initiatives/:projectId/updates/draft-context',
  '/v1/organizations/:organizationId/initiatives/:projectId/updates/:updateId',
  '/v1/organizations/:organizationId/initiatives/:projectId/updates/:updateId/comments',
  '/v1/organizations/:organizationId/initiatives/:projectId/resources',
  '/v1/organizations/:organizationId/guidance',
  '/v1/organizations/:organizationId/guidance/:slug',
  '/v1/organizations/:organizationId/guidance/cards',
  '/v1/organizations/:organizationId/guidance/cards/:slug',
  '/v1/organizations/:organizationId/agent-configuration',
  '/v1/organizations/:organizationId/agent-routing',
  '/v1/organizations/:organizationId/ai-catalog/models',
  '/v1/organizations/:organizationId/ai-catalog/models/:key',
  '/v1/organizations/:organizationId/ai-catalog/harnesses',
  '/v1/organizations/:organizationId/ai-catalog/harnesses/:key',
  '/v1/organizations/:organizationId/ai-catalog/runtime-options',
  '/v1/organizations/:organizationId/ai-catalog/attribution',
  '/v1/organizations/:organizationId/code/repositories',
  '/v1/organizations/:organizationId/code/repositories/:repositoryId/pull-requests/:number',
  '/v1/organizations/:organizationId/code/repositories/:repositoryId/pull-requests/:number/files',
  '/v1/organizations/:organizationId/code/github-user-links',
  '/v1/organizations/:organizationId/github/openapi',
  '/v1/organizations/:organizationId/delivery/fleet',
  '/v1/organizations/:organizationId/delivery/fleet/accounts',
  '/v1/organizations/:organizationId/delivery/accounts',
  '/v1/organizations/:organizationId/delivery/accounts/:accountRef',
  '/v1/organizations/:organizationId/delivery/ai-plans',
  '/v1/organizations/:organizationId/delivery/ai-plans/:planId',
  '/v1/organizations/:organizationId/delivery/subscriptions',
  '/v1/organizations/:organizationId/delivery/subscriptions/:subscriptionId',
  '/v1/organizations/:organizationId/delivery/daemon/commands/:commandId',
  '/v1/organizations/:organizationId/delivery/operation-locks',
  '/v1/organizations/:organizationId/delivery/lifecycle-health',
  '/v1/organizations/:organizationId/delivery/runtime-capabilities',
  '/v1/organizations/:organizationId/delivery/module-state',
  '/v1/organizations/:organizationId/delivery/repositories',
  '/v1/organizations/:organizationId/delivery/repositories/:repositoryId',
  '/v1/organizations/:organizationId/delivery/harness-sessions/:sessionId',
  '/v1/organizations/:organizationId/delivery/harness-sessions/:sessionId/authorization',
  '/v1/organizations/:organizationId/runtime/telemetry',
  '/v1/organizations/:organizationId/knowledge-sources',
  '/v1/organizations/:organizationId/knowledge-sources/:id',
  '/v1/organizations/:organizationId/teams/manageable',
  '/v1/organizations/:organizationId/teams/ownerless',
  '/v1/organizations/:organizationId/teams/:teamId/workflow-states',
  '/v1/organizations/:organizationId/teams/:teamId/cycle-settings',
  '/v1/organizations/:organizationId/teams/:teamId/cycles/current',
  '/v1/organizations/:organizationId/teams/:teamId/triage/count',
  '/v1/organizations/:organizationId/teams/:teamId/group-bindings/:bindingId/unbind-preview',
  '/v1/organizations/:organizationId/teams/:teamId/issue-template-defaults',
  '/v1/organizations/:organizationId/modules',
  '/v1/organizations/:organizationId/guidance/version',
  '/v1/organizations/:organizationId/guidance/for-repository',
  '/v1/organizations/:organizationId/guidance-admin',
  '/v1/organizations/:organizationId/guidance-admin/revisions/:revisionId',
  '/v1/organizations/:organizationId/guidance-admin/:slug/revisions/:revisionId',
  '/v1/organizations/:organizationId/guidance-admin/:slug',
  '/v1/organizations/:organizationId/preferences/definitions',
  '/v1/organizations/:organizationId/dashboard-layouts/:surface',
  '/v1/organizations/:organizationId/preferences/:key',
  '/v1/organizations/:organizationId/labels/:labelId',
  '/v1/organizations/:organizationId/delivery/daemon/commands',
  '/v1/organizations/:organizationId/delivery/ai-catalog/usage/:kind/:key',
  '/v1/organizations/:organizationId/delivery/ai-catalog/provider-models',
  '/v1/organizations/:organizationId/delivery/ai-catalog/runtime-options',
  '/v1/organizations/:organizationId/delivery/ai-catalog/providers',
  '/v1/organizations/:organizationId/delivery/ai-catalog/harnesses',
  '/v1/organizations/:organizationId/delivery/ai-catalog/models',
  '/v1/organizations/:organizationId/delivery/ai-catalog/routes',
  '/v1/organizations/:organizationId/delivery/ai-catalog/harness-routes',
  '/v1/organizations/:organizationId/delivery/ai-catalog/organizations',
  '/v1/organizations/:organizationId/delivery/ai-catalog/harness-models',
  '/v1/organizations/:organizationId/delivery/ai-catalog/observations',
  '/v1/organizations/:organizationId/delivery/ai-catalog/providers/:key',
  '/v1/organizations/:organizationId/delivery/ai-catalog/harnesses/:key',
  '/v1/organizations/:organizationId/delivery/ai-catalog/models/:key',
  '/v1/organizations/:organizationId/delivery/ai-catalog/routes/:key',
  '/v1/organizations/:organizationId/delivery/ai-catalog/organizations/:key',
  '/v1/organizations/:organizationId/delivery/ai-catalog/harness-models/:id',
  '/v1/organizations/:organizationId/layouts/resolve',
  '/v1/organizations/:organizationId/custom-modules/by-key/:moduleKey',
  '/v1/organizations/:organizationId/custom-modules/:moduleId/statuses',
  '/v1/organizations/:organizationId/custom-modules/:moduleId/records/:recordId/links',
  '/v1/organizations/:organizationId/custom-modules/:moduleId/reports/by-status',
  '/v1/organizations/:organizationId/custom-modules/:moduleId/reports/by-field',
  '/v1/organizations/:organizationId/custom-modules/:moduleId/reports/created',
  '/v1/organizations/:organizationId/dashboard-widgets',
  '/v1/organizations/:organizationId/project-templates/:templateId',
  '/v1/organizations/:organizationId/project-templates/:templateId/versions',
  '/v1/organizations/:organizationId/issue-templates/:templateId',
  '/v1/organizations/:organizationId/issue-templates/:templateId/versions',
  '/v1/organizations/:organizationId/automation-rules/:id/runs',
  '/v1/organizations/:organizationId/workflows/:workItemTypeId/blueprint',
  '/v1/organizations/:organizationId/import-jobs/:id/rows',
  '/v1/organizations/:organizationId/import-jobs/:id/linear/people',
  '/v1/organizations/:organizationId/import-jobs/:id/linear/report',
])

const ALL_MODULES = [
  'projects',
  'issues',
  'documentation',
  'delivery',
  'goals',
  'cycles',
  'calendar',
  'time-tracking',
  'project-finance',
  'reports',
  'automation',
  'integrations',
  'client-portal',
  'delivery-library',
  'custom-data',
]

const ALL_PERMISSIONS = [
  'projects.view',
  'projects.read',
  'projects.edit',
  'projects.create',
  'issues.view',
  'issues.edit',
  'issues.create',
  'docs.maintain',
  'delivery.view',
  'releases.manage',
  'releases.publish',
  'deployments.record',
  'deployments.promote',
  'settings.edit',
  'members.view',
]

describe.runIf(process.env.PROJECTS_KNOWLEDGE_DB_TESTS === '1')(
  'project access matrix generated from buildRoutes()',
  () => {
    const suffix = randomUUID().slice(0, 8)
    const now = 1793000000n
    const SERVICE_TOKEN = `matrix-svc-${suffix}`
    const ORG_ID = `org_mtx_${suffix}`
    const OTHER_ORG_ID = `org_other_${suffix}`
    const TENANT_ID = generateId('tenant')
    const OTHER_TENANT_ID = generateId('tenant')

    const USERS = {
      admin: {
        userId: `usr_admin_${suffix}`,
        membershipId: `mem_admin_${suffix}`,
        token: `tok_admin_${suffix}`,
        organizationId: ORG_ID,
        organizationRole: 'admin',
        memberType: 'member' as const,
      },
      member: {
        userId: `usr_member_${suffix}`,
        membershipId: `mem_member_${suffix}`,
        token: `tok_member_${suffix}`,
        organizationId: ORG_ID,
        organizationRole: 'member',
        memberType: 'member' as const,
      },
      viewer: {
        userId: `usr_viewer_${suffix}`,
        membershipId: `mem_viewer_${suffix}`,
        token: `tok_viewer_${suffix}`,
        organizationId: ORG_ID,
        organizationRole: 'member',
        memberType: 'member' as const,
      },
      guest: {
        userId: `usr_guest_${suffix}`,
        membershipId: `mem_guest_${suffix}`,
        token: `tok_guest_${suffix}`,
        organizationId: ORG_ID,
        organizationRole: 'member',
        memberType: 'guest' as const,
      },
      otherOrg: {
        userId: `usr_other_${suffix}`,
        membershipId: `mem_other_${suffix}`,
        token: `tok_other_${suffix}`,
        organizationId: OTHER_ORG_ID,
        organizationRole: 'admin',
        memberType: 'member' as const,
      },
    }

    const PUB_NAME = `Public Horizon ${suffix}`
    const PRV_NAME = `Private Vault Secret ${suffix}`
    const PUB_ISSUE_TITLE = `Public Issue Visible ${suffix}`
    const PRV_ISSUE_TITLE = `Secret Private Issue ${suffix}`

    type ProjectFixture = {
      id: string
      key: string
      issueId: string
      issueIdentifier: string
      entityId: string
      pageId: string
      pageKey: string
      planId: string
      phaseId: string
      runId: string
      stepId: string
      briefId: string
      executionId: string
      reportId: string
      decisionId: string
      verificationId: string
      criterionId: string
      taskId: string
      goalId: string
      approvalId: string
      cycleId: string
      taskListId: string
      discussionId: string
      updateId: string
      releaseUnitId: string
      releaseId: string
      timeEntryId: string
      budgetId: string
      rateId: string
      baselineId: string
      statementId: string
      exampleId: string
      walkthroughId: string
      cleanupReceiptId: string
      glossaryTermId: string
      reviewFindingId: string
      captureId: string
      automationRuleId: string
      customModuleId: string
      customModuleRecordId: string
      importJobId: string
      accessRequestId: string
      delegationTokenId: string
      handoffId: string
      /** A running orchestrator of the live view, and an agent under it. */
      liveRootId: string
      liveAgentId: string
    }

    let pub!: ProjectFixture
    let prv!: ProjectFixture
    let initiativeId!: string
    let sharedRepoId!: string
    let sharedTimesheetId!: string
    let teamOnlyCycleId!: string
    let workerToken!: string
    let app!: express.Express
    const allGetRoutes = extractMountedRoutes().filter(
      (r) =>
        r.method === 'GET' &&
        r.path.startsWith('/v1/organizations/:organizationId') &&
        !r.path.startsWith('/v1/organizations/:organizationId/runs/')
    )

    async function seedProjectFixture(
      label: 'PUB' | 'PRV',
      visibility: 'organization' | 'private',
      name: string
    ): Promise<ProjectFixture> {
      const key = `${label}${suffix.slice(0, 3)}`.toUpperCase()
      const createdProject = await projectsService.create(ORG_ID, {
        name,
        key,
        visibility,
      })
      if (createdProject.error) throw new Error(createdProject.error.message)
      const projectId = createdProject.data.id

      const createdIssue = await issuesService.create(ORG_ID, {
        projectId,
        title: label === 'PUB' ? PUB_ISSUE_TITLE : PRV_ISSUE_TITLE,
        assigneeUserId: USERS.member.userId,
      })
      if (createdIssue.error) throw new Error(createdIssue.error.message)
      const issueId = createdIssue.data.id
      const issueIdentifier = createdIssue.data.identifier

      const entityId = generateId('softwareEntity')
      await prisma.softwareEntity.create({
        data: {
          id: entityId,
          tenantId: TENANT_ID,
          projectId,
          key: `app-${label.toLowerCase()}-${suffix}`,
          name: `${label} App ${suffix}`,
          kind: 'application',
          docDepth: 'documented',
          createdAt: now,
          updatedAt: now,
        },
      })

      const pageId = generateId('docsPage')
      const pageKey = `${label.toLowerCase()}-guide-${suffix}`
      const revisionId = generateId('docsRevision')
      await prisma.docsPage.create({
        data: {
          id: pageId,
          tenantId: TENANT_ID,
          projectId,
          key: pageKey,
          title: `${label} Docs Guide ${suffix}`,
          entityId,
          mode: 'reference',
          audience: 'internal',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.docsRevision.create({
        data: {
          id: revisionId,
          tenantId: TENANT_ID,
          projectId,
          pageId,
          state: 'published',
          draftedByKind: 'user',
          draftedById: USERS.admin.userId,
          publishedAt: now,
          createdAt: now,
        },
      })
      await prisma.docsPage.update({
        where: { id: pageId },
        data: { publishedRevisionId: revisionId },
      })

      const planId = generateId('plan')
      await prisma.plan.create({
        data: {
          id: planId,
          tenantId: TENANT_ID,
          projectId,
          key: `plan-${label.toLowerCase()}-${suffix}`,
          title: `${label} Plan ${suffix}`,
          kind: 'plan',
          status: 'active',
          createdAt: now,
          updatedAt: now,
        },
      })
      const phaseId = generateId('planPhase')
      await prisma.planPhase.create({
        data: {
          id: phaseId,
          tenantId: TENANT_ID,
          projectId,
          planId,
          number: 1,
          title: `${label} Phase 1`,
          position: 0,
          createdAt: now,
          updatedAt: now,
        },
      })

      const runId = generateId('run')
      await prisma.run.create({
        data: {
          id: runId,
          tenantId: TENANT_ID,
          projectId,
          issueId,
          number: 1,
          title: `${label} Run`,
          status: 'implementing',
          targets: [],
          createdByUserId:
            label === 'PUB' ? USERS.member.userId : USERS.admin.userId,
          createdAt: now,
          updatedAt: now,
        },
      })
      const stepId = generateId('runStep')
      await prisma.runStep.create({
        data: {
          id: stepId,
          tenantId: TENANT_ID,
          runId,
          key: 'step-1',
          title: `${label} Step`,
          position: 0,
          createdAt: now,
          updatedAt: now,
        },
      })
      const briefId = generateId('brief')
      await prisma.brief.create({
        data: {
          id: briefId,
          tenantId: TENANT_ID,
          runId,
          phaseId,
          key: `brief-${label.toLowerCase()}-${suffix}`,
          title: `${label} Brief`,
          objective: 'Deliver work',
          bodyMarkdown: `# ${label} Brief`,
          scopePaths: [],
          forbiddenPaths: [],
          createdAt: now,
          updatedAt: now,
        },
      })
      const executionId = generateId('execution')
      await prisma.execution.create({
        data: {
          id: executionId,
          tenantId: TENANT_ID,
          runId,
          briefId,
          assignedIssueId: issueId,
          role: 'implementer',
          status: 'running',
          createdAt: now,
          updatedAt: now,
        },
      })
      const liveRootId = generateId('execution')
      const liveAgentId = generateId('execution')
      // Written now, so that `changes` has them; its cursor is at most an hour old.
      const written = BigInt(Math.floor(Date.now() / 1000))
      for (const [id, parentExecutionId] of [
        [liveRootId, null],
        [liveAgentId, liveRootId],
      ] as const)
        await prisma.execution.create({
          data: {
            id,
            tenantId: TENANT_ID,
            runId,
            parentExecutionId,
            delegationDepth: parentExecutionId ? 1 : 0,
            role: parentExecutionId ? 'implementer' : 'orchestrator',
            status: 'running',
            sessionTitle: `${label} live session`,
            startedAt: now,
            lastServerActivityAt: now,
            createdAt: now,
            updatedAt: written,
          },
        })
      const reportId = generateId('executionReport')
      await prisma.executionReport.create({
        data: {
          id: reportId,
          tenantId: TENANT_ID,
          executionId,
          sequence: 1,
          kind: 'implementation',
          status: 'final',
          result: 'completed',
          title: `${label} Report ${suffix}`,
          summary: `Report for ${name}`,
          bodyMarkdown: `# ${label} Report`,
          submittedAt: now,
          finalizedAt: now,
          createdAt: now,
          updatedAt: now,
        },
      })
      const decisionId = generateId('decision')
      await prisma.decision.create({
        data: {
          id: decisionId,
          tenantId: TENANT_ID,
          projectId,
          planId,
          runId,
          number: 1,
          title: `${label} Decision ${suffix}`,
          bodyMarkdown: `Decide for ${name}`,
          status: 'proposed',
          createdAt: now,
          updatedAt: now,
        },
      })
      const verificationId = generateId('verification')
      await prisma.verification.create({
        data: {
          id: verificationId,
          tenantId: TENANT_ID,
          runId,
          executionId,
          name: `${label} Check`,
          kind: 'test',
          status: 'passed',
          summary: 'ok',
          createdAt: now,
          updatedAt: now,
        },
      })
      const criterionId = generateId('acceptanceCriterion')
      await prisma.issueAcceptanceCriterion.create({
        data: {
          id: criterionId,
          tenantId: TENANT_ID,
          issueId,
          description: `${label} criterion`,
          position: 0,
          createdAt: now,
          updatedAt: now,
        },
      })
      const taskId = generateId('runTask')
      await prisma.runTask.create({
        data: {
          id: taskId,
          tenantId: TENANT_ID,
          projectId,
          issueId,
          title: `${label} Task`,
          description: 'Task',
          status: 'pending',
          position: 0,
          priority: 'medium',
          origin: 'agent',
          createdAt: now,
          updatedAt: now,
        },
      })
      const cleanupReceiptId = generateId('runCleanupReceipt')
      await prisma.runCleanupReceipt.create({
        data: {
          id: cleanupReceiptId,
          tenantId: TENANT_ID,
          runId,
          steps: [],
          remaining: [],
          createdAt: now,
          updatedAt: now,
        },
      })

      const goalId = generateId('goal')
      await prisma.goal.create({
        data: {
          id: goalId,
          tenantId: TENANT_ID,
          projectId,
          key: `g-${label.toLowerCase()}-${suffix}`,
          name: `${label} Goal ${suffix}`,
          createdAt: now,
          updatedAt: now,
        },
      })
      const approvalId = generateId('deliveryApproval')
      await prisma.deliveryApproval.create({
        data: {
          id: approvalId,
          tenantId: TENANT_ID,
          projectId,
          goalId,
          coversDecisions: true,
          coversMerges: false,
          coversDeploy: false,
          via: 'web',
          approvedByUserId: USERS.admin.userId,
          createdAt: now,
        },
      })
      const cycleId = generateId('cycle')
      await prisma.cycle.create({
        data: {
          id: cycleId,
          tenantId: TENANT_ID,
          projectId,
          number: label === 'PUB' ? 1 : 2,
          name: `${label} Cycle`,
          startsAt: now,
          endsAt: now + 86400n * 14n,
          createdAt: now,
          updatedAt: now,
        },
      })
      const taskListId = generateId('taskList')
      await prisma.taskList.create({
        data: {
          id: taskListId,
          tenantId: TENANT_ID,
          projectId,
          name: `${label} TaskList`,
          position: 0,
          createdAt: now,
          updatedAt: now,
        },
      })

      const discussionId = generateId('discussion')
      await prisma.discussion.create({
        data: {
          id: discussionId,
          tenantId: TENANT_ID,
          projectId,
          title: `${label} Discussion ${suffix}`,
          body: `Discussion for ${name}`,
          authorUserId: USERS.admin.userId,
          createdAt: now,
          updatedAt: now,
        },
      })
      const updateId = generateId('statusUpdate')
      await prisma.statusUpdate.create({
        data: {
          id: updateId,
          tenantId: TENANT_ID,
          subjectType: 'project',
          subjectId: projectId,
          health: 'on-track',
          body: `${label} Update`,
          publishedAt: now,
          createdAt: now,
          updatedAt: now,
        },
      })

      const releaseUnitId = generateId('releaseUnit')
      await prisma.releaseUnit.create({
        data: {
          id: releaseUnitId,
          tenantId: TENANT_ID,
          projectId,
          softwareEntityId: entityId,
          tagPrefix: `${label.toLowerCase()}-v-${suffix}`,
          createdAt: now,
          updatedAt: now,
        },
      })
      const releaseId = generateId('release')
      await prisma.release.create({
        data: {
          id: releaseId,
          tenantId: TENANT_ID,
          projectId,
          releaseUnitId,
          name: `${label} 1.0.0`,
          version: '1.0.0',
          status: 'released',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.deployment.create({
        data: {
          id: generateId('deployment'),
          tenantId: TENANT_ID,
          releaseId,
          environment: 'production',
          edition: 'cloud',
          provider: 'vercel',
          status: 'succeeded',
          startedAt: now,
          finishedAt: now + 10n,
          createdAt: now,
          updatedAt: now,
        },
      })

      const timeEntryId = generateId('timeEntry')
      await prisma.timeEntry.create({
        data: {
          id: timeEntryId,
          tenantId: TENANT_ID,
          projectId,
          issueId,
          userId: USERS.member.userId,
          startedAt: now,
          endedAt: now + 3600n,
          durationMinutes: 60,
          billable: true,
          note: `${label} Time`,
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.projectBilling.create({
        data: {
          id: generateId('projectBilling'),
          tenantId: TENANT_ID,
          projectId,
          currency: 'USD',
          billingMethod: 'time-and-materials',
          createdAt: now,
          updatedAt: now,
        },
      })
      const budgetId = generateId('budget')
      await prisma.budget.create({
        data: {
          id: budgetId,
          tenantId: TENANT_ID,
          projectId,
          scope: 'project',
          amountMinor: 100000,
          thresholdPercent: 80,
          createdAt: now,
          updatedAt: now,
        },
      })
      const rateId = generateId('rate')
      await prisma.rate.create({
        data: {
          id: rateId,
          tenantId: TENANT_ID,
          projectId,
          scope: 'project',
          billRateMinor: 10000,
          costRateMinor: 5000,
          createdAt: now,
          updatedAt: now,
        },
      })
      const baselineId = generateId('projectBaseline')
      await prisma.projectBaseline.create({
        data: {
          id: baselineId,
          tenantId: TENANT_ID,
          projectId,
          name: `${label} Baseline`,
          capturedBy: USERS.admin.userId,
          capturedAt: now,
        },
      })

      const statementId = generateId('softwareStatement')
      await prisma.softwareStatement.create({
        data: {
          id: statementId,
          tenantId: TENANT_ID,
          projectId,
          entityId,
          key: `stmt-${label.toLowerCase()}-${suffix}`,
          kind: 'rule',
          title: `${label} invariant`,
          statement: `${label} invariant for ${name}`,
          intent: 'agreed',
          answeredByUserId: USERS.admin.userId,
          answeredAt: now,
          createdAt: now,
          updatedAt: now,
        },
      })
      const exampleId = generateId('softwareExample')
      await prisma.softwareExample.create({
        data: {
          id: exampleId,
          tenantId: TENANT_ID,
          projectId,
          entityId,
          title: `${label} example`,
          given: `Given ${name}`,
          when: 'When invoked',
          then: 'Then it works',
          createdAt: now,
          updatedAt: now,
        },
      })
      const walkthroughId = generateId('walkthrough')
      await prisma.walkthrough.create({
        data: {
          id: walkthroughId,
          tenantId: TENANT_ID,
          projectId,
          entityId,
          title: `${label} walkthrough`,
          createdAt: now,
          updatedAt: now,
        },
      })

      const glossaryTermId = generateId('glossaryTerm')
      await prisma.glossaryTerm.create({
        data: {
          id: glossaryTermId,
          tenantId: TENANT_ID,
          projectId,
          term: `${label}Term${suffix}`,
          definition: `Term owned by ${name}`,
          status: 'agreed',
          createdAt: now,
          updatedAt: now,
        },
      })
      const reviewId = generateId('executionReview')
      await prisma.executionReview.create({
        data: {
          id: reviewId,
          tenantId: TENANT_ID,
          executionId,
          verdict: 'changes_requested',
          summaryMarkdown: `Review for ${name}`,
          createdAt: now,
        },
      })
      const reviewFindingId = generateId('reviewFinding')
      await prisma.reviewFinding.create({
        data: {
          id: reviewFindingId,
          tenantId: TENANT_ID,
          reviewId,
          executionId,
          briefId,
          position: 0,
          title: `${label} Finding ${suffix}`,
          descriptionMarkdown: `Finding for ${name}`,
          category: 'security',
          severity: 'major',
          cause: 'implementation',
          attribution: 'confirmed',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.usageObservation.create({
        data: {
          id: generateId('usageObservation'),
          tenantId: TENANT_ID,
          executionId,
          runId,
          projectId,
          harnessKey: 'claude',
          modelKey: 'claude-sonnet-4-6',
          source: 'transcript',
          requestKey: `claude:req-${label}-${suffix}`,
          inputTokens: 1000,
          outputTokens: 500,
          observedAt: now,
          createdAt: now,
          updatedAt: now,
        },
      })
      const captureId = generateId('capture')
      await prisma.capture.create({
        data: {
          id: captureId,
          tenantId: TENANT_ID,
          title: `${label} Capture ${name}`,
          status: 'inbox',
          createdBy: USERS.admin.userId,
          projectId,
          createdAt: now,
          updatedAt: now,
        },
      })
      const automationRuleId = generateId('automationRule')
      await prisma.automationRule.create({
        data: {
          id: automationRuleId,
          tenantId: TENANT_ID,
          projectId,
          name: `${label} Rule ${name}`,
          trigger: 'development.pull-request.opened',
          mode: 'shadow',
          createdAt: now,
          updatedAt: now,
        },
      })
      const customModuleId = generateId('customModule')
      await prisma.customModule.create({
        data: {
          id: customModuleId,
          tenantId: TENANT_ID,
          scope: 'project',
          projectId,
          key: `mod-${label.toLowerCase()}-${suffix}`,
          singularName: `${label} Mod`,
          pluralName: `${label} Mods ${name}`,
          createdAt: now,
          updatedAt: now,
        },
      })
      const customModuleRecordId = generateId('customModuleRecord')
      await prisma.customModuleRecord.create({
        data: {
          id: customModuleRecordId,
          tenantId: TENANT_ID,
          moduleId: customModuleId,
          projectId,
          title: `${label} Record ${name}`,
          statusKey: 'open',
          createdAt: now,
          updatedAt: now,
        },
      })
      const importJobId = generateId('importJob')
      await prisma.importJob.create({
        data: {
          id: importJobId,
          tenantId: TENANT_ID,
          source: 'csv',
          projectId,
          status: 'preview',
          contentHash: `hash-${label}-${suffix}`,
          createdAt: now,
          updatedAt: now,
        },
      })
      const mintedForFixture = await delegationService.issueDelegationToken(
        ORG_ID,
        executionId,
        {}
      )
      if (mintedForFixture.error)
        throw new Error(mintedForFixture.error.message)
      const delegationTokenId = mintedForFixture.data.id
      const handoffId = generateId('workHandoff')
      await prisma.workHandoff.create({
        data: {
          id: handoffId,
          tenantId: TENANT_ID,
          projectId,
          planId,
          title: `Handoff of ${name}`,
          harnessKey: 'claude-duet',
          model: 'example-model',
          createdAt: now,
          updatedAt: now,
          items: {
            create: {
              id: generateId('workHandoffItem'),
              briefId,
              issueId,
              position: 1,
              createdAt: now,
              updatedAt: now,
            },
          },
        },
      })
      const accessRequestId = generateId('delegationAccessRequest')
      await prisma.delegationAccessRequest.create({
        data: {
          id: accessRequestId,
          tenantId: TENANT_ID,
          executionId,
          parentExecutionId: executionId,
          tokenId: delegationTokenId,
          issueId,
          capability: 'issue.read',
          access: 'read',
          reason: `Access for ${name}`,
          createdAt: now,
        },
      })
      await prisma.attachmentLink.create({
        data: {
          id: generateId('attachmentLink'),
          tenantId: TENANT_ID,
          projectId,
          url: `https://example.invalid/${label.toLowerCase()}/spec.pdf`,
          name: `${label}-spec.pdf`,
          createdBy: USERS.admin.userId,
          createdAt: now,
          updatedAt: now,
        },
      })
      for (const user of [
        USERS.admin,
        USERS.member,
        USERS.viewer,
        USERS.guest,
      ]) {
        await prisma.notification.create({
          data: {
            id: generateId('notification'),
            tenantId: TENANT_ID,
            userId: user.userId,
            kind: 'mention',
            title: `Update on ${name}`,
            subjectType: 'project',
            subjectId: projectId,
            createdAt: now,
          },
        })
      }

      return {
        id: projectId,
        key,
        issueId,
        issueIdentifier,
        entityId,
        pageId,
        pageKey,
        planId,
        phaseId,
        runId,
        stepId,
        briefId,
        executionId,
        reportId,
        decisionId,
        verificationId,
        criterionId,
        taskId,
        goalId,
        approvalId,
        cycleId,
        taskListId,
        discussionId,
        updateId,
        releaseUnitId,
        releaseId,
        timeEntryId,
        budgetId,
        rateId,
        baselineId,
        statementId,
        exampleId,
        walkthroughId,
        cleanupReceiptId,
        glossaryTermId,
        reviewFindingId,
        captureId,
        automationRuleId,
        customModuleId,
        customModuleRecordId,
        importJobId,
        accessRequestId,
        delegationTokenId,
        handoffId,
        liveRootId,
        liveAgentId,
      }
    }

    function applyTestAuthProviders() {
      const directory = [
        USERS.admin,
        USERS.member,
        USERS.viewer,
        USERS.guest,
      ].map((u) => ({
        membershipId: u.membershipId,
        userId: u.userId,
        organizationRole: u.organizationRole,
        status: 'active' as const,
        memberType: u.memberType,
        projectsAccess: true,
        permissions: ALL_PERMISSIONS,
      }))

      const byToken = new Map(Object.values(USERS).map((u) => [u.token, u]))

      setProvidersForTest({
        identity: {
          ...providers.identity,
          verifySessionToken: async (token: string) => {
            const u = byToken.get(token)
            if (!u) return null
            return {
              userId: u.userId,
              organizationId: u.organizationId,
              realm: 'enterprise',
            }
          },
          resolveSessionAccess: async ({
            userId,
            organizationId,
          }: {
            token: string
            userId: string
            organizationId: string
          }) => {
            const u = Object.values(USERS).find(
              (entry) =>
                entry.userId === userId &&
                entry.organizationId === organizationId
            )
            if (!u) return { status: 'denied' as const }
            return {
              status: 'ok' as const,
              access: {
                userId: u.userId,
                organizationId: u.organizationId,
                appId: 'app_projects',
                modules: ALL_MODULES,
                permissions: ALL_PERMISSIONS,
                membershipId: u.membershipId,
                organizationRole: u.organizationRole,
                memberType: u.memberType,
              },
            }
          },
          loadCoreTeamPeople: async (organizationId: string) =>
            organizationId === ORG_ID ? directory : [],
        },
        entitlements: {
          resolveModules: async () => [...ALL_MODULES],
          resolveTeamEntitlements: async () => null,
        },
        flags: {
          resolveTeamFlags: async () =>
            new Set<import('@876/projects/teams').TeamFlag>(),
          evaluateTeamFlags: async () =>
            new Set<import('@876/projects/teams').TeamFlag>(),
        },
      })
      setServiceAuthenticatorForTests(
        createFakeServiceAuthenticator({
          [SERVICE_TOKEN]: fakePrincipal({
            scopes: ['projects.platform.manage', 'projects.capture.write'],
          }),
        })
      )
    }

    beforeEach(() => {
      applyTestAuthProviders()
    })

    beforeAll(async () => {
      applyTestAuthProviders()

      await prisma.tenant.createMany({
        data: [
          {
            id: TENANT_ID,
            organizationId: ORG_ID,
            createdAt: now,
            updatedAt: now,
          },
          {
            id: OTHER_TENANT_ID,
            organizationId: OTHER_ORG_ID,
            createdAt: now,
            updatedAt: now,
          },
        ],
      })
      await prisma.organizationModule.createMany({
        data: ALL_MODULES.map((moduleKey) => ({
          id: generateId('organizationModule'),
          tenantId: TENANT_ID,
          module: moduleKey,
          isEnabled: true,
          createdAt: now,
          updatedAt: now,
        })),
      })
      await seedWorkStructurePreset(TENANT_ID, 'software-development')

      pub = await seedProjectFixture('PUB', 'organization', PUB_NAME)
      prv = await seedProjectFixture('PRV', 'private', PRV_NAME)

      // Cross-project software graph edge: PUB app -> PRV app
      await prisma.softwareEntityRelation.create({
        data: {
          id: generateId('softwareEntityRelation'),
          tenantId: TENANT_ID,
          fromEntityId: pub.entityId,
          toEntityId: prv.entityId,
          type: 'calls',
          createdAt: now,
        },
      })

      // Initiative attaching BOTH PUB and PRV
      initiativeId = generateId('initiative')
      await prisma.initiative.create({
        data: {
          id: initiativeId,
          tenantId: TENANT_ID,
          slug: `ini-${suffix}`,
          name: `Initiative ${suffix}`,
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.initiativeProject.createMany({
        data: [
          {
            id: generateId('initiativeProject'),
            tenantId: TENANT_ID,
            initiativeId,
            projectId: pub.id,
            position: 0,
            createdAt: now,
          },
          {
            id: generateId('initiativeProject'),
            tenantId: TENANT_ID,
            initiativeId,
            projectId: prv.id,
            position: 1,
            createdAt: now,
          },
        ],
      })

      // Unified roster grants on PRV: viewer (viewer), guest (editor).
      // Neither admin nor member is on PRV's roster. Guest is NOT on PUB.
      await prisma.projectMember.createMany({
        data: [
          {
            id: generateId('projectMember'),
            tenantId: TENANT_ID,
            projectId: prv.id,
            userId: USERS.viewer.userId,
            membershipId: USERS.viewer.membershipId,
            role: 'viewer',
            createdAt: now,
          },
          {
            id: generateId('projectMember'),
            tenantId: TENANT_ID,
            projectId: prv.id,
            userId: USERS.guest.userId,
            membershipId: USERS.guest.membershipId,
            role: 'editor',
            createdAt: now,
          },
        ],
      })

      // Shared repository with attribution changes for BOTH PUB and PRV.
      sharedRepoId = generateId('repository')
      await prisma.repository.create({
        data: {
          id: sharedRepoId,
          tenantId: TENANT_ID,
          name: `Monorepo ${suffix}`,
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.projectRepository.createMany({
        data: [
          {
            id: generateId('projectRepository'),
            tenantId: TENANT_ID,
            projectId: pub.id,
            repositoryId: sharedRepoId,
            createdAt: now,
            updatedAt: now,
          },
          {
            id: generateId('projectRepository'),
            tenantId: TENANT_ID,
            projectId: prv.id,
            repositoryId: sharedRepoId,
            createdAt: now,
            updatedAt: now,
          },
        ],
      })
      for (const target of [pub, prv]) {
        const changeId = generateId('repositoryChange')
        await prisma.repositoryChange.create({
          data: {
            id: changeId,
            tenantId: TENANT_ID,
            repositoryId: sharedRepoId,
            source: 'execution-diff',
            runId: target.runId,
            executionId: target.executionId,
            sourceRef: `diff-${target.id}`,
            observedAt: now,
          },
        })
        await prisma.repositoryChangedPath.create({
          data: {
            id: generateId('repositoryChangedPath'),
            tenantId: TENANT_ID,
            changeId,
            repositoryId: sharedRepoId,
            path: 'shared/file.ts',
            status: 'modified',
            observedAt: now,
          },
        })
      }

      // Shared timesheet attaching BOTH PUB and PRV time entries.
      sharedTimesheetId = generateId('timesheet')
      await prisma.timesheet.create({
        data: {
          id: sharedTimesheetId,
          tenantId: TENANT_ID,
          userId: USERS.member.userId,
          periodStart: now - 86400n,
          periodEnd: now + 86400n,
          status: 'draft',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.timeEntry.updateMany({
        where: {
          tenantId: TENANT_ID,
          id: { in: [pub.timeEntryId, prv.timeEntryId] },
        },
        data: { timesheetId: sharedTimesheetId },
      })

      // Team-only cycle (projectId = null) for S4 check.
      const teamId = generateId('team')
      await prisma.team.create({
        data: {
          id: teamId,
          tenantId: TENANT_ID,
          name: `Core Team ${suffix}`,
          key: `TM${suffix.slice(0, 3)}`.toUpperCase(),
          slug: `tm-${suffix}`,
          createdAt: now,
          updatedAt: now,
        },
      })
      teamOnlyCycleId = generateId('cycle')
      await prisma.cycle.create({
        data: {
          id: teamOnlyCycleId,
          tenantId: TENANT_ID,
          projectId: null,
          teamId,
          number: 99,
          name: `Team Cycle ${suffix}`,
          startsAt: now,
          endsAt: now + 86400n * 7n,
          createdAt: now,
          updatedAt: now,
        },
      })

      // Mint a real delegation credential scoped to PUB's Execution.
      const minted = await delegationService.issueDelegationToken(
        ORG_ID,
        pub.executionId,
        {}
      )
      if (minted.error) throw new Error(minted.error.message)
      workerToken = minted.data.token

      app = createApp()
    }, 60_000)

    afterAll(async () => {
      setServiceAuthenticatorForTests(null)
      await prisma.tenant.deleteMany({
        where: { id: { in: [TENANT_ID, OTHER_TENANT_ID] } },
      })
      await disconnectDb()
    })

    function headersFor(
      actor:
        | 'admin'
        | 'member'
        | 'viewer'
        | 'guest'
        | 'otherOrg'
        | 'agentMember'
        | 'workerToken'
    ): Record<string, string> {
      if (actor === 'workerToken') {
        return { authorization: `Bearer ${workerToken}` }
      }
      if (actor === 'agentMember') {
        return {
          [SERVICE_TOKEN_HEADER]: SERVICE_TOKEN,
          'x-issue-actor-type': 'agent',
          'x-issue-actor-id': pub.executionId,
          'x-actor-user-id': USERS.member.userId,
        }
      }
      const u = USERS[actor]
      return {
        [SERVICE_TOKEN_HEADER]: SERVICE_TOKEN,
        'x-actor-session-token': u.token,
        'x-actor-membership-id': u.membershipId,
      }
    }

    function fillParams(template: string, target: ProjectFixture): string {
      const replacements: Record<string, string> = {
        ':organizationId': ORG_ID,
        ':projectId': target.id,
        ':issueRef': target.issueIdentifier,
        ':entityRef': target.entityId,
        ':entityId': target.entityId,
        ':pageRef': target.pageId,
        ':pageId': target.pageId,
        ':planId': target.planId,
        ':goalId': target.goalId,
        ':approvalId': target.approvalId,
        ':phaseId': target.phaseId,
        ':runId': target.runId,
        ':stepId': target.stepId,
        ':briefId': target.briefId,
        ':executionId': target.executionId,
        ':reportId': target.reportId,
        ':decisionId': target.decisionId,
        ':checkId': target.verificationId,
        ':criterionId': target.criterionId,
        ':taskId': target.taskId,
        ':receiptId': target.cleanupReceiptId,
        ':discussionId': target.discussionId,
        ':updateId': target.updateId,
        ':unitId': target.releaseUnitId,
        ':releaseId': target.releaseId,
        ':timeEntryId': target.timeEntryId,
        ':budgetId': target.budgetId,
        ':rateId': target.rateId,
        ':baselineId': target.baselineId,
        ':initiativeId': initiativeId,
        ':sessionId': target.executionId,
        ':orchestratorId': target.liveRootId,
        ':agentId': target.liveAgentId,
        ':requestId': target.accessRequestId,
        ':handoffId': target.handoffId,
        ':moduleId': target.customModuleId,
        ':recordId': target.customModuleRecordId,
        ':number': '1',
        ':setKey': 'overview',
        ':pullRequestId': 'pr_none',
        ':artifactId': 'art_none',
        ':kind': 'transcript',
        ':transcriptId': 'tr_none',
        ':traceId': 'trc_none',
        ':eventId': 'evt_none',
        ':fileId': 'file_none',
        ':dimension': 'status',
        ':id': template.includes('/goals/')
          ? target.goalId
          : template.includes('/cycles/')
            ? target.cycleId
            : template.includes('/task-lists/')
              ? target.taskListId
              : template.includes('/statements/')
                ? target.statementId
                : template.includes('/examples/')
                  ? target.exampleId
                  : template.includes('/walkthroughs/')
                    ? target.walkthroughId
                    : template.includes('/review-findings/')
                      ? target.reviewFindingId
                      : template.includes('/automation-rules/')
                        ? target.automationRuleId
                        : template.includes('/import-jobs/')
                          ? target.importJobId
                          : template.includes('/glossary-terms/')
                            ? target.glossaryTermId
                            : 'id_none',
      }
      let out = template
      for (const [k, v] of Object.entries(replacements)) {
        out = out.replaceAll(k, v)
      }
      if (template.endsWith('/docs/pages/by-key')) {
        out += `?key=${encodeURIComponent(target.pageKey)}`
      } else if (template.endsWith('/docs/search')) {
        out += '?q=Docs'
      } else if (template.endsWith('/docs/why')) {
        out += '?path=src/index.ts'
      } else if (template.endsWith('/documents/by-path')) {
        out += '?path=plan.md'
      } else if (template.endsWith('/gantt')) {
        out += '?zoom=month'
      } else if (template.endsWith('/compare')) {
        out += '?from=1.0.0&to=1.0.0'
      } else if (
        template.endsWith('/record-attachments') ||
        template.endsWith('/record-attachments/:fileId/content')
      ) {
        out += `?resourceType=project&resourceId=${target.id}`
      } else if (template.endsWith('/followers')) {
        out += `?subjectType=project&subjectId=${target.id}`
      } else if (template.endsWith('/followers/subscription')) {
        out += `?subjectType=project&subjectId=${target.id}`
      } else if (template.endsWith('/reactions')) {
        out += `?subjectType=status_update&subjectId=${target.updateId}`
      } else if (template === '/v1/organizations/:organizationId/reviews') {
        out += `?execution=${target.executionId}`
      } else if (template.endsWith('/delivery/work-context')) {
        out += `?planId=${target.planId}`
      } else if (template.endsWith('/delivery/attribution')) {
        out += `?executionId=${target.executionId}`
      } else if (template === '/v1/organizations/:organizationId/goals') {
        out += `?projectId=${target.id}`
      }
      return out
    }

    // Collect every single-project-target GET route directly from `buildRoutes()`.
    // The feed requires a person. Receipts conceal either inaccessible project.
    const feedArticle =
      '/v1/organizations/:organizationId/status-update-feed/:updateId'
    const promotionReads = [
      '/v1/organizations/:organizationId/milestone-promotions/origin/:projectId',
      '/v1/organizations/:organizationId/milestone-promotions/:goalId/receipt',
      '/v1/organizations/:organizationId/milestone-promotions/:goalId',
    ]
    const SINGLE_PROJECT_GET_TEMPLATES = allGetRoutes
      .map((r) => r.path)
      .filter(
        (path) =>
          !promotionReads.includes(path) &&
          !NON_PROJECT_ORG_GET_ROUTES.has(path) &&
          (path.includes(':projectId') ||
            path.includes(':issueRef') ||
            path.includes(':runId') ||
            path.includes(':briefId') ||
            path.includes(':executionId') ||
            path.includes(':reportId') ||
            path.includes(':decisionId') ||
            path.includes(':stepId') ||
            path.includes(':checkId') ||
            path.includes(':criterionId') ||
            path.includes(':taskId') ||
            path.includes(':receiptId') ||
            path.includes(':planId') ||
            path.includes(':approvalId') ||
            path.includes('/delivery/goals/:goalId/') ||
            path.includes(':phaseId') ||
            path.includes(':baselineId') ||
            path.includes(':timeEntryId') ||
            path.includes(':eventId') ||
            path === '/v1/organizations/:organizationId/goals' ||
            path.startsWith('/v1/organizations/:organizationId/goals/:id') ||
            path.startsWith('/v1/organizations/:organizationId/cycles/:id') ||
            path.startsWith(
              '/v1/organizations/:organizationId/task-lists/:id'
            ) ||
            path === '/v1/organizations/:organizationId/record-attachments' ||
            path ===
              '/v1/organizations/:organizationId/record-attachments/:fileId/content' ||
            path === '/v1/organizations/:organizationId/followers' ||
            path ===
              '/v1/organizations/:organizationId/followers/subscription' ||
            path === '/v1/organizations/:organizationId/reactions' ||
            path === '/v1/organizations/:organizationId/reviews' ||
            path === '/v1/organizations/:organizationId/review-findings/:id' ||
            path.startsWith(
              '/v1/organizations/:organizationId/delivery/live/orchestrators/:orchestratorId'
            ) ||
            path.startsWith(
              '/v1/organizations/:organizationId/delivery/live/agents/:agentId'
            ) ||
            path ===
              '/v1/organizations/:organizationId/delivery/agent-sessions/:sessionId' ||
            path ===
              '/v1/organizations/:organizationId/delivery/access-requests/:requestId' ||
            path ===
              '/v1/organizations/:organizationId/delivery/work-handoffs/:handoffId' ||
            path === '/v1/organizations/:organizationId/automation-rules/:id' ||
            path ===
              '/v1/organizations/:organizationId/custom-modules/:moduleId' ||
            path ===
              '/v1/organizations/:organizationId/custom-modules/:moduleId/records' ||
            path ===
              '/v1/organizations/:organizationId/custom-modules/:moduleId/records/:recordId' ||
            path === '/v1/organizations/:organizationId/import-jobs/:id' ||
            path === '/v1/organizations/:organizationId/glossary-terms/:id' ||
            path ===
              '/v1/organizations/:organizationId/delivery/work-context' ||
            path === '/v1/organizations/:organizationId/delivery/attribution')
      )

    const VIEW_LISTS = [
      'projects',
      'goals/all',
      'cycles',
      'initiatives',
      'issues',
      'status-update-feed',
      'delivery/runs',
      'delivery/reports',
      'behaviour-changes',
    ]
    const LIST_VIEW_SURFACES = [
      ...VIEW_LISTS.flatMap((list) => [
        { route: list, query: 'view=system:all' },
        { route: `${list}/counts`, query: '' },
        { route: `${list}/view-fields`, query: '' },
      ]),
      { route: 'list-views/options', query: 'record=project' },
    ]

    const ORG_LIST_GET_SURFACES: Array<{
      routeTemplate: string
      path: (actorUserId: string) => string
      checkLeak: (
        bodyText: string,
        hidden: ProjectFixture,
        hiddenName: string
      ) => void
      agentStatus?: number
    }> = [
      {
        routeTemplate: '/v1/organizations/:organizationId/projects',
        path: () => `/v1/organizations/${ORG_ID}/projects`,
        checkLeak: (text, hidden, hiddenName) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hiddenName)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/projects',
        path: () => `/v1/organizations/${ORG_ID}/projects?view=system:all`,
        checkLeak: (text, hidden, hiddenName) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hiddenName)
        },
      },
      ...LIST_VIEW_SURFACES.map(({ route, query }) => ({
        routeTemplate: `/v1/organizations/:organizationId/${route}`,
        // The updates people read need a person; agents are denied with 403.
        agentStatus: route.startsWith('status-update-feed') ? 403 : 200,
        path: () => `/v1/organizations/${ORG_ID}/${route}?${query}`,
        checkLeak: (
          text: string,
          hidden: ProjectFixture,
          hiddenName: string
        ) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hiddenName)
        },
      })),
      {
        routeTemplate: '/v1/organizations/:organizationId/issues',
        path: () =>
          `/v1/organizations/${ORG_ID}/issues?q=${encodeURIComponent(suffix)}`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hidden.issueIdentifier)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/docs/system-map',
        path: () => `/v1/organizations/${ORG_ID}/docs/system-map`,
        checkLeak: (text, hidden, hiddenName) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hiddenName)
          expect(text).not.toContain(hidden.entityId)
        },
      },
      {
        routeTemplate:
          '/v1/organizations/:organizationId/exports/work-items.csv',
        path: () => `/v1/organizations/${ORG_ID}/exports/work-items.csv`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.issueIdentifier)
          expect(text).not.toContain(hidden.key)
        },
      },
      {
        routeTemplate:
          '/v1/organizations/:organizationId/exports/time-entries.csv',
        path: () => `/v1/organizations/${ORG_ID}/exports/time-entries.csv`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hidden.timeEntryId)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/home-dashboard',
        path: (userId) =>
          `/v1/organizations/${ORG_ID}/home-dashboard?assigneeUserId=${userId}`,
        checkLeak: (text, hidden, hiddenName) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hiddenName)
          expect(text).not.toContain(hidden.issueIdentifier)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/notifications',
        path: (userId) =>
          `/v1/organizations/${ORG_ID}/notifications?userId=${userId}`,
        checkLeak: (text, hidden, hiddenName) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hiddenName)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/deployments/current',
        path: () => `/v1/organizations/${ORG_ID}/deployments/current`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hidden.releaseId)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/releases/shipped',
        path: () =>
          `/v1/organizations/${ORG_ID}/releases/shipped?from=${Number(now) - 100}&to=${Number(now) + 100}`,
        checkLeak: (text, hidden, hiddenName) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hiddenName)
        },
      },
      {
        routeTemplate:
          '/v1/organizations/:organizationId/initiatives/:initiativeId/projects',
        path: () =>
          `/v1/organizations/${ORG_ID}/initiatives/${initiativeId}/projects`,
        checkLeak: (text, hidden, hiddenName) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hiddenName)
        },
      },
      {
        routeTemplate:
          '/v1/organizations/:organizationId/initiatives/:initiativeId/rollup',
        path: () =>
          `/v1/organizations/${ORG_ID}/initiatives/${initiativeId}/rollup`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.id)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/initiatives/rollups',
        path: () =>
          `/v1/organizations/${ORG_ID}/initiatives/rollups?ids=${initiativeId}`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.id)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/goals/all',
        path: () => `/v1/organizations/${ORG_ID}/goals/all`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hidden.goalId)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/cycles',
        path: () => `/v1/organizations/${ORG_ID}/cycles`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hidden.cycleId)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/time-entries',
        path: () => `/v1/organizations/${ORG_ID}/time-entries`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hidden.timeEntryId)
        },
      },
      {
        routeTemplate:
          '/v1/organizations/:organizationId/time-entries/timer/current',
        path: (userId) =>
          `/v1/organizations/${ORG_ID}/time-entries/timer/current?userId=${userId}`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.id)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/time-summary',
        path: () =>
          `/v1/organizations/${ORG_ID}/time-summary?from=${Number(now) - 100}&to=${Number(now) + 7200}&groupBy=project`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.id)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/events',
        path: () => `/v1/organizations/${ORG_ID}/events`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.id)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/calendar',
        path: () =>
          `/v1/organizations/${ORG_ID}/calendar?from=${Number(now) - 100}&to=${Number(now) + 7200}&kinds=project,goal,work-item`,
        checkLeak: (text, hidden, hiddenName) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hiddenName)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/my-work',
        path: (userId) =>
          `/v1/organizations/${ORG_ID}/my-work?userId=${userId}`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hidden.issueIdentifier)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/delivery/reports',
        path: () => `/v1/organizations/${ORG_ID}/delivery/reports`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hidden.reportId)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/delivery/runs',
        path: () => `/v1/organizations/${ORG_ID}/delivery/runs`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.runId)
          expect(text).not.toContain(hidden.issueIdentifier)
        },
      },
      {
        routeTemplate:
          '/v1/organizations/:organizationId/delivery/decision-references',
        path: () =>
          `/v1/organizations/${ORG_ID}/delivery/decision-references?targetType=doc&targetId=${prv.pageId}`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.decisionId)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/glossary-terms',
        path: () => `/v1/organizations/${ORG_ID}/glossary-terms`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.id)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/reports/export',
        path: () =>
          `/v1/organizations/${ORG_ID}/reports/export?key=project-health&scope=organization`,
        checkLeak: (text, hidden, hiddenName) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hiddenName)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/teams/people',
        path: () => `/v1/organizations/${ORG_ID}/teams/people`,
        // Teams API requires a human principal; agents are denied with 403.
        agentStatus: 403,
        checkLeak: (text, hidden, hiddenName) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hiddenName)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/review-findings',
        path: () => `/v1/organizations/${ORG_ID}/review-findings`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.reviewFindingId)
          expect(text).not.toContain(hidden.executionId)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/reviews/quality',
        path: () => `/v1/organizations/${ORG_ID}/reviews/quality`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hidden.executionId)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/reviews/patterns',
        path: () => `/v1/organizations/${ORG_ID}/reviews/patterns`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.reviewFindingId)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/reviews/unreviewed',
        path: () => `/v1/organizations/${ORG_ID}/reviews/unreviewed`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.executionId)
        },
      },
      {
        routeTemplate:
          '/v1/organizations/:organizationId/delivery/agent-sessions',
        path: () =>
          `/v1/organizations/${ORG_ID}/delivery/agent-sessions?state=all`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hidden.executionId)
        },
      },
      {
        routeTemplate:
          '/v1/organizations/:organizationId/delivery/live/orchestrators',
        path: () =>
          `/v1/organizations/${ORG_ID}/delivery/live/orchestrators?scope=team&expand[]=data.project&expand[]=data.issues&expand[]=data.agents`,
        checkLeak: (text, hidden, hiddenName) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hidden.liveRootId)
          expect(text).not.toContain(hidden.liveAgentId)
          expect(text).not.toContain(hidden.issueIdentifier)
          expect(text).not.toContain(hiddenName)
        },
      },
      {
        routeTemplate:
          '/v1/organizations/:organizationId/delivery/live/changes',
        path: () =>
          `/v1/organizations/${ORG_ID}/delivery/live/changes?scope=team&since=${liveCursorNow()}`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.liveRootId)
          expect(text).not.toContain(hidden.liveAgentId)
        },
      },
      {
        routeTemplate:
          '/v1/organizations/:organizationId/delivery/work-handoffs',
        path: () =>
          `/v1/organizations/${ORG_ID}/delivery/work-handoffs?state=all`,
        checkLeak: (text, hidden, hiddenName) => {
          expect(text).not.toContain(hidden.handoffId)
          expect(text).not.toContain(hiddenName)
        },
      },
      {
        routeTemplate:
          '/v1/organizations/:organizationId/delivery/work-handoffs/outside',
        path: () =>
          `/v1/organizations/${ORG_ID}/delivery/work-handoffs/outside`,
        checkLeak: (text, hidden, hiddenName) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hiddenName)
        },
      },
      {
        routeTemplate:
          '/v1/organizations/:organizationId/delivery/usage/summary',
        path: () =>
          `/v1/organizations/${ORG_ID}/delivery/usage/summary?since=2026-10-01&until=2026-12-31&groupBy=project`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hidden.runId)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/captures',
        path: () => `/v1/organizations/${ORG_ID}/captures`,
        checkLeak: (text, hidden, hiddenName) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hidden.captureId)
          expect(text).not.toContain(hiddenName)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/timesheets',
        path: () => `/v1/organizations/${ORG_ID}/timesheets`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hidden.timeEntryId)
        },
      },
      {
        routeTemplate:
          '/v1/organizations/:organizationId/timesheets/:timesheetId',
        path: () =>
          `/v1/organizations/${ORG_ID}/timesheets/${sharedTimesheetId}`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hidden.timeEntryId)
          // Totals count only the entries the caller can see.
          const parsed = JSON.parse(text) as { data?: unknown }
          const body = (parsed.data ?? parsed) as {
            entries?: Array<{ durationMinutes: number | null }>
            totals?: { entryCount: number; totalMinutes: number }
          }
          if (body.entries) {
            expect(body.totals).toBeDefined()
            if (!body.totals) return
            expect(body.totals.entryCount).toBe(body.entries.length)
            expect(body.totals.totalMinutes).toBe(
              body.entries.reduce((sum, e) => sum + (e.durationMinutes ?? 0), 0)
            )
          }
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/code/overview',
        path: () => `/v1/organizations/${ORG_ID}/code/overview`,
        checkLeak: (text, hidden, hiddenName) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hiddenName)
        },
      },
      {
        routeTemplate:
          '/v1/organizations/:organizationId/code/automation/shadow-results',
        path: () =>
          `/v1/organizations/${ORG_ID}/code/automation/shadow-results`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hidden.issueId)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/automation-rules',
        path: () => `/v1/organizations/${ORG_ID}/automation-rules`,
        checkLeak: (text, hidden, hiddenName) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hidden.automationRuleId)
          expect(text).not.toContain(hiddenName)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/custom-modules',
        path: () => `/v1/organizations/${ORG_ID}/custom-modules`,
        checkLeak: (text, hidden, hiddenName) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hidden.customModuleId)
          expect(text).not.toContain(hiddenName)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/import-jobs',
        path: () => `/v1/organizations/${ORG_ID}/import-jobs`,
        checkLeak: (text, hidden) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hidden.importJobId)
        },
      },
      {
        routeTemplate: '/v1/organizations/:organizationId/daily-review',
        path: () => `/v1/organizations/${ORG_ID}/daily-review`,
        checkLeak: (text, hidden, hiddenName) => {
          expect(text).not.toContain(hidden.id)
          expect(text).not.toContain(hiddenName)
        },
      },
    ]

    it('accounts for every mounted GET route in buildRoutes()', () => {
      const covered = new Set([
        feedArticle,
        ...promotionReads,
        ...SINGLE_PROJECT_GET_TEMPLATES,
        ...ORG_LIST_GET_SURFACES.map((s) => s.routeTemplate),
        ...NON_PROJECT_ORG_GET_ROUTES,
      ])
      const uncovered = allGetRoutes
        .map((r) => r.path)
        .filter((path) => !covered.has(path))
      expect(uncovered).toEqual([])
      expect(SINGLE_PROJECT_GET_TEMPLATES.length).toBeGreaterThan(70)
    })

    // The 404s of the matrix mean something only if these can be read at all.
    it('reads the live sessions of a private project for an admin', async () => {
      const live = `/v1/organizations/${ORG_ID}/delivery/live`
      for (const path of [
        `${live}/orchestrators/${prv.liveRootId}`,
        `${live}/orchestrators/${prv.liveRootId}/agents`,
        `${live}/agents/${prv.liveAgentId}`,
        `${live}/agents/${prv.liveAgentId}/todos`,
      ]) {
        const res = await request(app).get(path).set(headersFor('admin'))
        expect(res.status, `admin GET ${path}`).toBe(200)
      }
      const listed = await request(app)
        .get(`${live}/orchestrators?scope=team`)
        .set(headersFor('admin'))
      expect(listed.text).toContain(prv.liveRootId)
      const changed = await request(app)
        .get(`${live}/changes?scope=team&since=${liveCursorNow()}`)
        .set(headersFor('admin'))
      expect(changed.text).toContain(prv.liveRootId)
    })

    it('lets only its own people and an administrator change a session', async () => {
      const sessions = `/v1/organizations/${ORG_ID}/delivery/agent-sessions`
      const session = async (owner: string | null, issueId = pub.issueId) => {
        const id = generateId('execution')
        await prisma.execution.create({
          data: {
            id,
            tenantId: TENANT_ID,
            runId: pub.runId,
            assignedIssueId: issueId,
            role: 'orchestrator',
            sessionTitle: 'Session of somebody',
            status: 'running',
            createdAt: now,
            updatedAt: now,
          },
        })
        if (owner)
          await prisma.issueClaim.create({
            data: {
              id: generateId('issueClaim'),
              tenantId: TENANT_ID,
              projectId: pub.id,
              issueId: pub.issueId,
              runId: pub.runId,
              executionId: id,
              ownerUserId: owner,
              ownerName: 'Mara Owner',
              startedAt: now,
              lastHeartbeatAt: now,
              createdAt: now,
              updatedAt: now,
            },
          })
        return id
      }
      type Caller = Parameters<typeof headersFor>[0]
      const update = (id: string, actor: Caller) =>
        request(app)
          .post(`${sessions}/${id}/update`)
          .set(headersFor(actor))
          .send({ stage: 'implementing' })
      const end = (id: string, actor: Caller) =>
        request(app)
          .post(`${sessions}/${id}/end`)
          .set(headersFor(actor))
          .send({ outcome: 'completed', summary: 'Done.' })
      const cancel = (id: string, actor: Caller) =>
        request(app)
          .post(`/v1/organizations/${ORG_ID}/delivery/executions/${id}/cancel`)
          .set(headersFor(actor))
          .send({ reason: 'Stop.' })
      const adminChanges = (executionId: string) =>
        prisma.deliveryEvent.findMany({
          where: {
            tenantId: TENANT_ID,
            executionId,
            eventType: 'execution.changed-by-admin',
          },
        })

      const owned = await session(USERS.member.userId)
      for (const call of [update, end, cancel]) {
        const other = await call(owned, 'viewer')
        expect(other.status).toBe(403)
        expect(other.body.error).toMatchObject({
          code: 'agent-sessions/not-yours',
          details: {
            owner: { userId: USERS.member.userId, userName: 'Mara Owner' },
          },
        })
        expect((await call(owned, 'workerToken')).status).toBe(403)
        expect((await call(owned, 'guest')).status).toBe(404)
      }
      // Both the person and an agent with the credential of that person.
      expect((await update(owned, 'member')).status).toBe(200)
      expect((await update(owned, 'agentMember')).status).toBe(200)
      expect(await adminChanges(owned)).toEqual([])

      expect((await end(owned, 'admin')).status).toBe(200)
      expect(await adminChanges(owned)).toMatchObject([
        { actorUserId: USERS.admin.userId },
      ])

      const own = await session(USERS.member.userId)
      expect((await end(own, 'member')).status).toBe(200)

      const nobodys = await session(null)
      expect((await update(nobodys, 'viewer')).status).toBe(200)
      const read = await request(app)
        .get(`${sessions}/${nobodys}`)
        .set(headersFor('viewer'))
      expect(read.body.data).toMatchObject({ userId: null })

      await prisma.execution.update({
        where: { id: pub.executionId },
        data: { sessionTitle: 'Session of the worker' },
      })
      expect((await update(pub.executionId, 'workerToken')).status).toBe(200)

      // An agent without a person acts for the owner of its own session.
      const agent = (id: string, own?: string) =>
        request(app)
          .post(`${sessions}/${id}/update`)
          .set({
            [SERVICE_TOKEN_HEADER]: SERVICE_TOKEN,
            'x-issue-actor-type': 'agent',
            ...(own ? { 'x-876-agent-session': own } : {}),
          })
          .send({ stage: 'implementing' })
      const members = await session(USERS.member.userId)
      const admins = await session(USERS.admin.userId)
      const viewers = await session(USERS.viewer.userId)
      const nameless = await agent(members)
      const refused = await agent(members, viewers)
      expect(
        [nameless, refused].map((r) => [r.status, r.body.error?.code])
      ).toEqual([
        [403, 'agent-sessions/not-yours'],
        [403, 'agent-sessions/not-yours'],
      ])
      expect((await agent(members, members)).status).toBe(200)

      // Only who may change a session may put another one under it.
      const start = (actor: Caller, parentId: string, more = {}) =>
        request(app)
          .post(sessions)
          .set(headersFor(actor))
          .send({
            title: 'Child',
            projectId: pub.id,
            parent: { sessionId: parentId },
            ...more,
          })
      for (const response of [
        await start('viewer', members),
        await start('viewer', members, { briefId: pub.briefId }),
        await request(app)
          .post(`${sessions}/${nobodys}/update`)
          .set(headersFor('viewer'))
          .send({ parentId: members }),
      ]) {
        expect(response.status).toBe(403)
        expect(response.body.error.code).toBe('agent-sessions/not-yours')
      }
      expect(
        await prisma.execution.count({ where: { parentExecutionId: members } })
      ).toBe(0)
      expect((await start('member', members)).status).toBe(201)

      // The owner can change between the check and the write.
      const summary = { outcome: 'completed' as const, summary: 'Done.' }
      const before = { ownerUserId: USERS.viewer.userId }
      const late = await agentSessionsService.end(ORG_ID, admins, summary, {
        ...before,
        askAgain: async () => getError('agent-sessions/not-yours'),
      })
      expect(late.error?.code).toBe('agent-sessions/not-yours')
      const rights = {
        ...before,
        askAgain: async () => {
          rights.ownerUserId = USERS.admin.userId
          return null
        },
      }
      const ended = await agentSessionsService.end(
        ORG_ID,
        admins,
        summary,
        rights
      )
      expect(ended.data?.state).toBe('ended')

      // Its Run is open to everybody, the Issue it works on is not.
      const hidden = await session(USERS.member.userId, prv.issueId)
      for (const path of [
        `${sessions}/${hidden}`,
        `${sessions}?projectId=${pub.id}&state=all`,
      ]) {
        const member = await request(app).get(path).set(headersFor('member'))
        expect(member.status).toBe(200)
        expect(member.text).toContain(hidden)
        expect(member.text).not.toContain(prv.issueId)
        expect(member.text).not.toContain(prv.issueIdentifier)
        const admin = await request(app).get(path).set(headersFor('admin'))
        expect(admin.text).toContain(prv.issueId)
      }
    }, 60_000)

    it('lets only who may change a session give it a worker', async () => {
      const delivery = `/v1/organizations/${ORG_ID}/delivery`
      type Caller = Parameters<typeof headersFor>[0]
      const claimOf = (executionId: string, ownerUserId: string) => ({
        id: generateId('issueClaim'),
        tenantId: TENANT_ID,
        projectId: pub.id,
        issueId: pub.issueId,
        runId: pub.runId,
        executionId,
        ownerUserId,
        ownerName: 'Mara Owner',
        startedAt: now,
        lastHeartbeatAt: now,
        createdAt: now,
        updatedAt: now,
      })
      const session = async (owner: string, more = {}) => {
        const id = generateId('execution')
        await prisma.execution.create({
          data: {
            id,
            tenantId: TENANT_ID,
            runId: pub.runId,
            assignedIssueId: pub.issueId,
            role: 'orchestrator',
            sessionTitle: 'Session of somebody',
            status: 'running',
            createdAt: now,
            updatedAt: now,
            ...more,
          },
        })
        await prisma.issueClaim.create({ data: claimOf(id, owner) })
        return id
      }
      const attempt = (actor: Caller, parent: object) =>
        request(app)
          .post(`${delivery}/briefs/${pub.briefId}/attempts`)
          .set(headersFor(actor))
          .send({ parent, join: true, allowOpenDecisions: true })
      const delegate = (actor: Caller, parentExecutionId: string, more = {}) =>
        request(app)
          .post(`${delivery}/delegations`)
          .set(headersFor(actor))
          .send({
            parentExecutionId,
            briefId: pub.briefId,
            join: true,
            allowOpenDecisions: true,
            ...more,
          })
      const workers = (parentExecutionId: string) =>
        prisma.execution.count({ where: { parentExecutionId } })
      const nativeRef = `codex:parent-${suffix}`
      const members = await session(USERS.member.userId, { nativeRef })

      for (const response of [
        await attempt('viewer', { sessionId: members }),
        await attempt('viewer', { nativeRef }),
        await delegate('viewer', members),
        await delegate('viewer', members, { independent: true }),
      ]) {
        expect(response.status).toBe(403)
        expect(response.body.error?.code).toBe('agent-sessions/not-yours')
      }
      expect(await workers(members)).toBe(0)
      expect((await attempt('member', { sessionId: members })).status).toBe(201)
      expect((await delegate('member', members)).status).toBe(201)
      expect(await workers(members)).toBe(2)

      // A parent in a Project that the caller may not open does not exist.
      const hidden = await attempt('member', { sessionId: prv.liveRootId })
      expect(hidden.status).toBe(404)

      // The machine that runs a worker of this Brief starts it again.
      const machineId = `machine-${suffix}`
      await prisma.machine.create({
        data: {
          id: machineId,
          tenantId: TENANT_ID,
          label: machineId,
          ownerUserId: USERS.viewer.userId,
          createdAt: now,
          updatedAt: now,
        },
      })
      const [worker] = await prisma.execution.findMany({
        where: { parentExecutionId: members },
      })
      await prisma.daemonCommand.create({
        data: {
          id: `command-${suffix}`,
          tenantId: TENANT_ID,
          machineId,
          kind: 'delegate_start',
          status: 'finished',
          executionId: worker!.id,
          payload: {},
          createdAt: now,
          expiresAt: now,
          updatedAt: now,
        },
      })
      expect((await delegate('viewer', members)).status).toBe(201)
      expect((await attempt('viewer', { sessionId: members })).status).toBe(201)
      const otherWork = await delegate('viewer', members, {
        briefId: undefined,
        issue: pub.issueIdentifier,
        task: 'Other work.',
      })
      expect(otherWork.status).toBe(403)

      // The parent can get another owner between the question and the write.
      const transaction = prisma.$transaction.bind(prisma)
      for (const call of [
        (id: string) => attempt('viewer', { sessionId: id }),
        (id: string) => delegate('viewer', id),
        (id: string) =>
          request(app)
            .post(`${delivery}/agent-sessions`)
            .set(headersFor('viewer'))
            .send({ title: 'C', projectId: pub.id, parent: { sessionId: id } }),
        async (id: string) =>
          request(app)
            .post(
              `${delivery}/agent-sessions/${await session(USERS.viewer.userId)}/update`
            )
            .set(headersFor('viewer'))
            .send({ parentId: id }),
      ]) {
        const parent = await session(USERS.viewer.userId)
        const spy = vi
          .spyOn(prisma, '$transaction')
          .mockImplementationOnce((async (...args: never[]) => {
            await prisma.issueClaim.updateMany({
              where: { executionId: parent },
              data: { ownerUserId: USERS.member.userId },
            })
            return (transaction as (...args: never[]) => unknown)(...args)
          }) as never)
        const late = await call(parent)
        spy.mockRestore()
        expect(late.status).toBe(403)
        expect(late.body.error?.code).toBe('agent-sessions/not-yours')
        expect(await workers(parent)).toBe(0)
      }
    }, 60_000)

    describe('a write that places a session', () => {
      const delivery = `/v1/organizations/${ORG_ID}/delivery`
      type Caller = Parameters<typeof headersFor>[0]
      let sessions = 0
      const session = async (owner: string) => {
        const id = generateId('execution')
        const nativeRef = `codex:moved-${suffix}-${++sessions}`
        await prisma.execution.create({
          data: {
            id,
            tenantId: TENANT_ID,
            runId: pub.runId,
            assignedIssueId: pub.issueId,
            nativeRef,
            role: 'orchestrator',
            sessionTitle: 'Session of somebody',
            status: 'running',
            createdAt: now,
            updatedAt: now,
          },
        })
        await prisma.issueClaim.create({
          data: {
            id: generateId('issueClaim'),
            tenantId: TENANT_ID,
            projectId: pub.id,
            issueId: pub.issueId,
            runId: pub.runId,
            executionId: id,
            ownerUserId: owner,
            ownerName: 'Mara Owner',
            startedAt: now,
            lastHeartbeatAt: now,
            createdAt: now,
            updatedAt: now,
          },
        })
        return { id, nativeRef }
      }
      const post = (actor: Caller, path: string, body: object) =>
        request(app)
          .post(`${delivery}/${path}`)
          .set(headersFor(actor))
          .send(body)
      const stored = (id: string) =>
        prisma.execution.findUniqueOrThrow({
          where: { id },
          select: {
            briefId: true,
            nativeRef: true,
            status: true,
            finishedAt: true,
          },
        })
      const workers = (parentExecutionId: string) =>
        prisma.execution.count({ where: { parentExecutionId } })
      const refused = (response: request.Response) => {
        expect(response.body.error?.code).toBe('agent-sessions/not-yours')
        expect(response.status).toBe(403)
      }
      /** The owner gets another one between the question and the write. */
      const refusedAfterTakeover = async (
        call: (own: { id: string; nativeRef: string }) => request.Test
      ) => {
        const own = await session(USERS.viewer.userId)
        const unchanged = await stored(own.id)
        const transaction = prisma.$transaction.bind(prisma)
        const spy = vi
          .spyOn(prisma, '$transaction')
          .mockImplementationOnce((async (...args: never[]) => {
            await prisma.issueClaim.updateMany({
              where: { executionId: own.id },
              data: { ownerUserId: USERS.member.userId },
            })
            return (transaction as (...args: never[]) => unknown)(...args)
          }) as never)
        const late = await call(own)
        spy.mockRestore()
        refused(late)
        expect(await stored(own.id)).toEqual(unchanged)
        expect(await workers(own.id)).toBe(0)
      }

      it('asks who may change a session before a Brief attempt moves it', async () => {
        const attempt = (actor: Caller, named: object) =>
          post(actor, `briefs/${pub.briefId}/attempts`, {
            ...named,
            join: true,
            allowOpenDecisions: true,
          })
        const start = (actor: Caller, nativeRef: string, more = {}) =>
          post(actor, 'agent-sessions', {
            title: 'Take the Brief',
            briefId: pub.briefId,
            nativeRef,
            join: true,
            ...more,
          })

        const members = await session(USERS.member.userId)
        const before = await stored(members.id)
        for (const response of [
          await attempt('viewer', { sessionId: members.id }),
          await attempt('viewer', { nativeRef: members.nativeRef }),
          await start('viewer', members.nativeRef),
          await start('viewer', members.nativeRef, { unplanned: true }),
        ])
          refused(response)
        expect(await stored(members.id)).toEqual(before)
        expect(await workers(members.id)).toBe(0)

        // A session in a Project that the caller may not open does not exist.
        expect(
          (await attempt('member', { sessionId: prv.liveRootId })).status
        ).toBe(404)

        await refusedAfterTakeover((own) =>
          attempt('viewer', { sessionId: own.id })
        )
        // Unplanned, so that the write of the attempt is the first one.
        await refusedAfterTakeover((own) =>
          start('viewer', own.nativeRef, { unplanned: true })
        )

        expect(
          (await attempt('member', { sessionId: members.id })).status
        ).toBe(201)
        const joined = await session(USERS.member.userId)
        expect((await start('member', joined.nativeRef)).status).toBeLessThan(
          300
        )
        expect((await stored(joined.id)).briefId).toBe(pub.briefId)
      }, 60_000)

      it('asks who may change a parent before an Execution is created in a Run', async () => {
        const direct = (actor: Caller, parentExecutionId: string) =>
          post(actor, `runs/${pub.runId}/executions`, {
            role: 'implementer',
            parentExecutionId,
            allowOpenDecisions: true,
          })
        const external = (actor: Caller, parentExecutionId: string) =>
          post(actor, `runs/${pub.runId}/external-executions`, {
            issueId: pub.issueId,
            parentExecutionId,
            harness: 'codex-cloud',
            model: 'gpt-5.5-codex',
            pullRequestUrl: 'https://github.com/876-workspace/example/pull/1',
            reportMarkdown: 'Done elsewhere.',
          })

        const members = await session(USERS.member.userId)
        for (const response of [
          await direct('viewer', members.id),
          await external('viewer', members.id),
        ])
          refused(response)
        expect(await workers(members.id)).toBe(0)

        // A session in a Project that the caller may not open does not exist.
        expect((await direct('member', prv.liveRootId)).status).toBe(404)

        await refusedAfterTakeover((own) => direct('viewer', own.id))

        expect((await direct('member', members.id)).status).toBe(201)
        expect((await external('member', members.id)).status).toBe(201)
      }, 60_000)
    })

    it('hides individual updates outside the reader’s project scope', async () => {
      for (const [actor, target] of [
        ['member', prv],
        ['guest', pub],
        ['otherOrg', pub],
        ['agentMember', prv],
        ['workerToken', prv],
      ] as const) {
        const response = await request(app)
          .get(fillParams(feedArticle, target))
          .set(headersFor(actor))
        expect(response.status).toBe(
          actor === 'member' || actor === 'guest' ? 404 : 403
        )
        expect(response.body.data).toBeNull()
        expect(JSON.stringify(response.body)).not.toContain(
          target === prv ? 'PRV Update' : 'PUB Update'
        )
      }
    })

    it('conceals a promotion when either project is private to the reader', async () => {
      const base = `/v1/organizations/${ORG_ID}/milestone-promotions`
      await prisma.milestonePromotion.createMany({
        data: [pub, prv].map((source) => ({
          tenantId: TENANT_ID,
          goalId: source.goalId,
          sourceProjectId: source.id,
          projectId: source === pub ? prv.id : pub.id,
          createdByUserId: USERS.admin.userId,
          createdAt: now,
        })),
      })
      for (const source of [pub, prv]) {
        const target = source === pub ? prv : pub
        for (const path of [
          `${base}/origin/${target.id}`,
          `${base}/${source.goalId}/receipt`,
        ]) {
          const admin = await request(app).get(path).set(headersFor('admin'))
          expect(admin.status).toBe(200)
          expect(admin.body.data.receipt.project.id).toBe(target.id)
          for (const actor of ['member', 'guest'] as const) {
            const response = await request(app).get(path).set(headersFor(actor))
            expect(response.status).toBe(200)
            expect(response.body.data).toEqual({ receipt: null })
          }
          for (const actor of [
            'otherOrg',
            'agentMember',
            'workerToken',
          ] as const) {
            const response = await request(app).get(path).set(headersFor(actor))
            expect(response.status).toBe(403)
            expect(JSON.stringify(response.body)).not.toContain(PRV_NAME)
          }
        }
      }
      const preview = await request(app)
        .get(`${base}/${prv.goalId}`)
        .set(headersFor('member'))
      expect(preview.status).toBe(404)
    })

    it('keeps the runs of a private project rule from a member outside it', async () => {
      const runs = (rule: string, part = '') =>
        request(app).get(
          `/v1/organizations/${ORG_ID}/automation-runs${part}?rule=${rule}`
        )

      for (const part of ['', '/counts'])
        expect(
          (await runs(prv.automationRuleId, part).set(headersFor('member')))
            .status
        ).toBe(404)
      expect(
        (await runs(pub.automationRuleId).set(headersFor('member'))).status
      ).toBe(200)
      expect(
        (await runs(prv.automationRuleId).set(headersFor('admin'))).status
      ).toBe(200)
    })

    it('enforces the one access function across every project-scoped GET route generated from buildRoutes()', async () => {
      const uniqueTemplates = [...new Set(SINGLE_PROJECT_GET_TEMPLATES)]
      for (const template of uniqueTemplates) {
        const prvPath = fillParams(template, prv)
        const pubPath = fillParams(template, pub)

        // 1. Member (not on PRV): PRV MUST answer 404, never 200 or 403 locked name.
        const memberPrv = await request(app)
          .get(prvPath)
          .set(headersFor('member'))
        expect(memberPrv.status, `member GET ${template} (PRV)`).toBe(404)
        expect(JSON.stringify(memberPrv.body)).not.toContain(PRV_NAME)

        // 2. Guest (added ONLY to PRV): PUB MUST answer 404, never 200 or 403.
        const guestPub = await request(app)
          .get(pubPath)
          .set(headersFor('guest'))
        expect(guestPub.status, `guest GET ${template} (PUB)`).toBe(404)
        expect(JSON.stringify(guestPub.body)).not.toContain(PUB_NAME)

        // 3. Other organization: MUST answer 403 (never 200).
        const otherRes = await request(app)
          .get(pubPath)
          .set(headersFor('otherOrg'))
        expect(otherRes.status, `otherOrg GET ${template} (PUB)`).toBe(403)

        // 4. Agent launched by member: PRV MUST answer 404 (inherits member ceiling).
        const agentPrv = await request(app)
          .get(prvPath)
          .set(headersFor('agentMember'))
        expect(agentPrv.status, `agentMember GET ${template} (PRV)`).toBe(404)
        expect(JSON.stringify(agentPrv.body)).not.toContain(PRV_NAME)

        // 5. Delegated worker scoped to PUB: PRV MUST be refused (403 or 404), never 200.
        const workerPrv = await request(app)
          .get(prvPath)
          .set(headersFor('workerToken'))
        expect([401, 403, 404], `workerToken GET ${template} (PRV)`).toContain(
          workerPrv.status
        )
        expect(JSON.stringify(workerPrv.body)).not.toContain(PRV_NAME)
      }
    }, 120_000)

    it('lets admin and project viewer read PRV, lets guest read PRV, and blocks viewer writes with 403', async () => {
      const coreChecks = [
        `/v1/organizations/${ORG_ID}/projects/${prv.id}`,
        `/v1/organizations/${ORG_ID}/projects/${prv.id}/overview`,
        `/v1/organizations/${ORG_ID}/issues/${prv.issueIdentifier}`,
        `/v1/organizations/${ORG_ID}/projects/${prv.id}/docs/pages`,
        `/v1/organizations/${ORG_ID}/projects/${prv.id}/docs/pages/${prv.pageId}`,
        `/v1/organizations/${ORG_ID}/projects/${prv.id}/software-entities`,
        `/v1/organizations/${ORG_ID}/projects/${prv.id}/plans`,
        `/v1/organizations/${ORG_ID}/delivery/runs/${prv.runId}`,
        `/v1/organizations/${ORG_ID}/delivery/decisions/${prv.decisionId}`,
        `/v1/organizations/${ORG_ID}/projects/${prv.id}/releases`,
        `/v1/organizations/${ORG_ID}/projects/${prv.id}/discussions`,
        `/v1/organizations/${ORG_ID}/projects/${prv.id}/updates`,
        `/v1/organizations/${ORG_ID}/projects/${prv.id}/billing`,
        `/v1/organizations/${ORG_ID}/goals/${prv.goalId}`,
        `/v1/organizations/${ORG_ID}/time-entries/${prv.timeEntryId}`,
      ]

      for (const path of coreChecks) {
        const adminRes = await request(app).get(path).set(headersFor('admin'))
        expect(
          adminRes.status,
          `admin GET ${path}: ${JSON.stringify(adminRes.body)}`
        ).toBe(200)

        const viewerRes = await request(app).get(path).set(headersFor('viewer'))
        expect(viewerRes.status, `viewer GET ${path}`).toBe(200)

        const guestRes = await request(app).get(path).set(headersFor('guest'))
        expect(guestRes.status, `guest GET ${path}`).toBe(200)
      }

      // Viewer cannot write to PRV (403 forbidden, not 404).
      const viewerPatch = await request(app)
        .patch(`/v1/organizations/${ORG_ID}/projects/${prv.id}`)
        .set(headersFor('viewer'))
        .send({ name: 'Should fail' })
      expect(viewerPatch.status).toBe(403)

      // Member cannot write to PRV (404 hidden, never reveals existence).
      const memberPatch = await request(app)
        .patch(`/v1/organizations/${ORG_ID}/projects/${prv.id}`)
        .set(headersFor('member'))
        .send({ name: 'Should fail' })
      expect(memberPatch.status).toBe(404)

      // Delegated worker CAN read its own PUB Run & Issue.
      const workerRun = await request(app)
        .get(`/v1/organizations/${ORG_ID}/delivery/runs/${pub.runId}`)
        .set(headersFor('workerToken'))
      expect(workerRun.status).toBe(200)
    })

    it('omits hidden projects from every org-level list, search, export, notification, report, and graph edge surface', async () => {
      for (const surface of ORG_LIST_GET_SURFACES) {
        // Admin sees 200 across all surfaces.
        const adminRes = await request(app)
          .get(surface.path(USERS.admin.userId))
          .set(headersFor('admin'))
        expect(adminRes.status, `admin ${surface.routeTemplate}`).toBe(200)

        // Member never sees PRV anywhere in the response.
        const memberRes = await request(app)
          .get(surface.path(USERS.member.userId))
          .set(headersFor('member'))
        expect(memberRes.status, `member ${surface.routeTemplate}`).toBe(200)
        surface.checkLeak(memberRes.text, prv, PRV_NAME)

        // Guest never sees PUB anywhere in the response.
        const guestRes = await request(app)
          .get(surface.path(USERS.guest.userId))
          .set(headersFor('guest'))
        expect(guestRes.status, `guest ${surface.routeTemplate}`).toBe(200)
        surface.checkLeak(guestRes.text, pub, PUB_NAME)

        // Agent launched by member never sees PRV anywhere in the response.
        const agentRes = await request(app)
          .get(surface.path(USERS.member.userId))
          .set(headersFor('agentMember'))
        expect(agentRes.status, `agentMember ${surface.routeTemplate}`).toBe(
          surface.agentStatus ?? 200
        )
        surface.checkLeak(agentRes.text, prv, PRV_NAME)

        // Other org is always denied (403).
        const otherRes = await request(app)
          .get(surface.path(USERS.otherOrg.userId))
          .set(headersFor('otherOrg'))
        expect(otherRes.status, `otherOrg ${surface.routeTemplate}`).toBe(403)
      }

      // Software graph edge on PUB entity detail: admin sees cross-project edge to PRV,
      // member and agent launched by member do NOT see PRV in relations.
      const detailPath = `/v1/organizations/${ORG_ID}/projects/${pub.id}/software-entities/${pub.entityId}/detail`
      const adminDetail = await request(app)
        .get(detailPath)
        .set(headersFor('admin'))
      expect(adminDetail.status).toBe(200)
      expect(adminDetail.text).toContain(prv.entityId)

      const memberDetail = await request(app)
        .get(detailPath)
        .set(headersFor('member'))
      expect(memberDetail.status).toBe(200)
      expect(memberDetail.text).not.toContain(prv.entityId)
      expect(memberDetail.text).not.toContain(PRV_NAME)

      const agentDetail = await request(app)
        .get(detailPath)
        .set(headersFor('agentMember'))
      expect(agentDetail.status).toBe(200)
      expect(agentDetail.text).not.toContain(prv.entityId)
      expect(agentDetail.text).not.toContain(PRV_NAME)

      // A report scoped to an explicit hidden Project is refused.
      for (const key of ['issue-details', 'execution-summary']) {
        const reportPath = `/v1/organizations/${ORG_ID}/reports/export?key=${key}&scope=project&scopeId=${prv.id}`
        const res = await request(app).get(reportPath).set(headersFor('member'))
        expect(res.status, `member explicit PRV ${reportPath}`).toBe(403)
      }
    }, 60_000)

    it('enforces Review 11 write guards, repo+path attribution, initiative counts, team cycles, and viewer/guest/MCP agent credentials', async () => {
      // B9: GET /delivery/attribution?repositoryId=&path= must omit PRV executions, briefs, and runs.
      const attrRes = await request(app)
        .get(
          `/v1/organizations/${ORG_ID}/delivery/attribution?repositoryId=${sharedRepoId}&path=shared/file.ts`
        )
        .set(headersFor('member'))
      expect(attrRes.status).toBe(200)
      expect(attrRes.text).toContain(pub.executionId)
      expect(attrRes.text).not.toContain(prv.executionId)
      expect(attrRes.text).not.toContain(prv.runId)
      expect(attrRes.text).not.toContain(prv.briefId)

      // B10: GET /delivery/usage/summary with explicit hidden projectId or runId returns 404.
      expect(
        (
          await request(app)
            .get(
              `/v1/organizations/${ORG_ID}/delivery/usage/summary?since=2026-10-01&until=2026-12-31&projectId=${prv.id}`
            )
            .set(headersFor('member'))
        ).status
      ).toBe(404)
      expect(
        (
          await request(app)
            .get(
              `/v1/organizations/${ORG_ID}/delivery/usage/summary?since=2026-10-01&until=2026-12-31&runId=${prv.runId}`
            )
            .set(headersFor('member'))
        ).status
      ).toBe(404)

      // B11: POST repo-link, access-request decision, delegation-token revoke/refresh enforce project write.
      expect(
        (
          await request(app)
            .post(
              `/v1/organizations/${ORG_ID}/delivery/repositories/${sharedRepoId}/projects`
            )
            .set(headersFor('member'))
            .send({ projectId: prv.id })
        ).status
      ).toBe(404)
      expect(
        (
          await request(app)
            .post(
              `/v1/organizations/${ORG_ID}/delivery/repositories/${sharedRepoId}/projects`
            )
            .set(headersFor('viewer'))
            .send({ projectId: prv.id })
        ).status
      ).toBe(403)
      expect(
        (
          await request(app)
            .post(
              `/v1/organizations/${ORG_ID}/delivery/access-requests/${prv.accessRequestId}/decision`
            )
            .set(headersFor('member'))
            .send({ decision: 'denied' })
        ).status
      ).toBe(404)
      expect(
        (
          await request(app)
            .post(
              `/v1/organizations/${ORG_ID}/delivery/delegation-tokens/${prv.delegationTokenId}/revoke`
            )
            .set(headersFor('member'))
            .send({})
        ).status
      ).toBe(404)

      // B7: POST /reviews, /escaped-defects, /corrections on PRV return 404 for member & 403 for viewer.
      expect(
        (
          await request(app)
            .post(`/v1/organizations/${ORG_ID}/reviews`)
            .set(headersFor('member'))
            .send({
              execution: prv.executionId,
              verdict: 'accepted',
              summary: 'ok',
            })
        ).status
      ).toBe(404)
      expect(
        (
          await request(app)
            .post(`/v1/organizations/${ORG_ID}/reviews`)
            .set(headersFor('viewer'))
            .send({
              execution: prv.executionId,
              verdict: 'accepted',
              summary: 'ok',
            })
        ).status
      ).toBe(403)
      expect(
        (
          await request(app)
            .post(`/v1/organizations/${ORG_ID}/corrections`)
            .set(headersFor('member'))
            .send({
              findingIds: [prv.reviewFindingId],
              title: 'Fix',
              objective: 'Fix',
            })
        ).status
      ).toBe(404)

      // B8: POST /delivery/agent-sessions on PRV returns 404 for member.
      expect(
        (
          await request(app)
            .post(`/v1/organizations/${ORG_ID}/delivery/agent-sessions`)
            .set(headersFor('member'))
            .send({ projectId: prv.id, title: 'Unauthorized' })
        ).status
      ).toBe(404)
      expect(
        (
          await request(app)
            .post(
              `/v1/organizations/${ORG_ID}/delivery/agent-sessions/${prv.executionId}/update`
            )
            .set(headersFor('member'))
            .send({ stage: 'coding' })
        ).status
      ).toBe(404)
      // Neither the Issue of a child nor its parent may be out of reach.
      for (const body of [
        { parent: { sessionId: pub.liveRootId }, issueKey: prv.issueId },
        { parent: { sessionId: prv.liveRootId }, issueKey: pub.issueId },
      ])
        expect(
          (
            await request(app)
              .post(`/v1/organizations/${ORG_ID}/delivery/agent-sessions`)
              .set(headersFor('member'))
              .send({ title: 'Unauthorized child', ...body })
          ).status
        ).toBe(404)

      // B14: Captures write guards (create, update, promote into PRV, discard, delete).
      expect(
        (
          await request(app)
            .post(`/v1/organizations/${ORG_ID}/captures`)
            .set(headersFor('member'))
            .send({
              title: 'Hidden capture',
              createdBy: USERS.member.userId,
              projectId: prv.id,
            })
        ).status
      ).toBe(404)
      expect(
        (
          await request(app)
            .patch(`/v1/organizations/${ORG_ID}/captures/${prv.captureId}`)
            .set(headersFor('member'))
            .send({ title: 'Mutated' })
        ).status
      ).toBe(404)
      expect(
        (
          await request(app)
            .post(
              `/v1/organizations/${ORG_ID}/captures/${pub.captureId}/promote`
            )
            .set(headersFor('member'))
            .send({ projectId: prv.id })
        ).status
      ).toBe(404)
      expect(
        (
          await request(app)
            .delete(`/v1/organizations/${ORG_ID}/captures/${prv.captureId}`)
            .set(headersFor('member'))
        ).status
      ).toBe(404)

      // B15: PATCH /time-entries/:pub moving to PRV returns 404 for member & 403 for viewer; stopTimer on PRV timer fails.
      expect(
        (
          await request(app)
            .patch(
              `/v1/organizations/${ORG_ID}/time-entries/${pub.timeEntryId}`
            )
            .set(headersFor('member'))
            .send({ userId: USERS.member.userId, projectId: prv.id })
        ).status
      ).toBe(404)
      expect(
        (
          await request(app)
            .patch(
              `/v1/organizations/${ORG_ID}/time-entries/${pub.timeEntryId}`
            )
            .set(headersFor('viewer'))
            .send({ userId: USERS.viewer.userId, projectId: prv.id })
        ).status
      ).toBe(403)

      // B16: GET /initiatives/:id/projects total_count hides PRV; PUT /order rejects hidden PRV.
      const initProjectsRes = await request(app)
        .get(`/v1/organizations/${ORG_ID}/initiatives/${initiativeId}/projects`)
        .set(headersFor('member'))
      expect(initProjectsRes.status).toBe(200)
      expect(initProjectsRes.body.data.data).toHaveLength(1)
      expect(initProjectsRes.body.data.total_count).toBe(1)

      const reorderRes = await request(app)
        .put(
          `/v1/organizations/${ORG_ID}/initiatives/${initiativeId}/projects/order`
        )
        .set(headersFor('member'))
        .send({ projectIds: [pub.id, prv.id] })
      expect(reorderRes.status).toBe(404)
      expect(reorderRes.text).not.toContain(PRV_NAME)

      // B17b: POST /automation-rules/:pub/test with hidden projectId returns 404.
      expect(
        (
          await request(app)
            .post(
              `/v1/organizations/${ORG_ID}/automation-rules/${pub.automationRuleId}/test`
            )
            .set(headersFor('member'))
            .send({ projectId: prv.id, subjectId: prv.issueId })
        ).status
      ).toBe(404)

      // S4: Team-only cycle is hidden from guests and delegated workers.
      const guestCycles = await request(app)
        .get(`/v1/organizations/${ORG_ID}/cycles`)
        .set(headersFor('guest'))
      expect(guestCycles.status).toBe(200)
      expect(guestCycles.text).not.toContain(teamOnlyCycleId)
      expect(
        (
          await request(app)
            .get(`/v1/organizations/${ORG_ID}/cycles/${teamOnlyCycleId}`)
            .set(headersFor('guest'))
        ).status
      ).toBe(404)

      // S8 / B1: Viewer-launched agent can read PRV, gets 403 on write to PRV;
      // Guest-launched agent cannot read PUB; MCP-style agent headers inherit member scope.
      const viewerAgentHeaders = {
        [SERVICE_TOKEN_HEADER]: SERVICE_TOKEN,
        'x-issue-actor-type': 'agent',
        'x-issue-actor-id': 'mcp-client',
        'x-actor-user-id': USERS.viewer.userId,
      }
      expect(
        (
          await request(app)
            .get(`/v1/organizations/${ORG_ID}/projects/${prv.id}`)
            .set(viewerAgentHeaders)
        ).status
      ).toBe(200)
      expect(
        (
          await request(app)
            .patch(`/v1/organizations/${ORG_ID}/projects/${prv.id}`)
            .set(viewerAgentHeaders)
            .send({ name: 'Viewer agent cannot write' })
        ).status
      ).toBe(403)

      const guestAgentHeaders = {
        [SERVICE_TOKEN_HEADER]: SERVICE_TOKEN,
        'x-issue-actor-type': 'agent',
        'x-issue-actor-id': 'mcp-client',
        'x-actor-user-id': USERS.guest.userId,
      }
      expect(
        (
          await request(app)
            .get(`/v1/organizations/${ORG_ID}/projects/${pub.id}`)
            .set(guestAgentHeaders)
        ).status
      ).toBe(404)

      const mcpMemberHeaders = {
        [SERVICE_TOKEN_HEADER]: SERVICE_TOKEN,
        'x-issue-actor-type': 'agent',
        'x-issue-actor-id': 'mcp-client',
        'x-actor-user-id': USERS.member.userId,
      }
      const mcpProjects = await request(app)
        .get(`/v1/organizations/${ORG_ID}/projects`)
        .set(mcpMemberHeaders)
      expect(mcpProjects.status).toBe(200)
      expect(mcpProjects.text).not.toContain(prv.id)
      expect(mcpProjects.text).not.toContain(PRV_NAME)
    }, 60_000)
  }
)
