import { createAgentSessionRouter } from '../modules/agent-sessions/index.js'
import {
  createHandoffAgentRouter,
  createWorkHandoffsRouter,
} from '../modules/work-handoffs/index.js'
import { createAgentConfigurationRouter } from '../modules/agent-configuration/agent-configuration.routes.js'
import { Router } from 'express'
import {
  createContactProjectAccessResolver,
  createCustomersRouter,
  createCustomersPortalApiRouter,
  customersBilling,
  customersStorage,
} from '../modules/customers/index.js'
import {
  createDeliveryLibraryRouter,
  deliveryLibraryBilling,
} from '../modules/delivery-library/index.js'
import { requireInternalKey } from './internal-auth.js'
import { requireModules } from './module-access.js'
import { authorizeProjectsScope } from './scoped-auth.js'
import {
  createAuthMethodsRouter,
  createLocalAuthRouter,
} from '../modules/local-access/index.js'
import {
  createHostServicesRouter,
  createServiceTokenRouter,
} from '../modules/host-services/index.js'
import { createIssueIntakeRouter } from '../modules/issue-intake/index.js'
import { createWorkspaceAnnouncementsRouter } from '../modules/workspace-announcements/index.js'
import { createModuleStateRouter } from '../modules/module-state/index.js'
import { createAppFrameRouter } from '../modules/app-frame/index.js'
import { createGuidanceRouter } from '../modules/guidance/index.js'
import { createPreferencesRouter } from '../modules/preferences/index.js'
import { createListViewsRouter } from '../modules/list-views/index.js'
import { createReviewsRouter } from '../modules/reviews/index.js'
import { createExternalWorkItemsRouter } from '../modules/external-work-items/index.js'

import {
  createCodeRouter,
  createGitHubWebhookRouter,
} from '../modules/code/index.js'
import { createCalendarRouter } from '../modules/calendar/calendar.routes.js'
import { createFinanceRouter } from '../modules/finance/finance.routes.js'
import { createReportsRouter } from '../modules/reports/reports.routes.js'
import { createTimeRouter } from '../modules/time/time.routes.js'
import { createIssueTracesRouter } from '../modules/issues/issue-traces.routes.js'
import { createIssueDraftsRouter } from '../modules/issues/issue-drafts.routes.js'
import { createIssueRetentionInternalRouter } from '../modules/issues/issue-retention.internal-routes.js'
import { createIssueAutoCloseInternalRouter } from '../modules/issues/issue-auto-close.internal-routes.js'
import { createIssuesRouter } from '../modules/issues/issues.routes.js'
import { createLabelsRouter } from '../modules/labels/labels.routes.js'
import { createCapturesRouter } from '../modules/captures/captures.routes.js'
import { createDevelopmentLinksRouter } from '../modules/development-links/development-links.routes.js'
import {
  createRunsRouter,
  createDeliveryRecoveryInternalRouter,
  createHistoricalReconciliationRouter,
} from '../modules/delivery/index.js'
import { createHarnessSessionRouter } from '../modules/harness-sessions/index.js'
import {
  createAgentCaptureInternalRouter,
  createAgentCaptureRouter,
} from '../modules/agent-capture/index.js'
import {
  createAiCatalogInternalRouter,
  createAiCatalogRouter,
  createPlatformAiCatalogRouter,
} from '../modules/ai-catalog/index.js'
import { createRunTaskRouter } from '../modules/run-tasks/index.js'
import { createAutomationRouter } from '../modules/automation/automation.routes.js'
import { createCustomModulesRouter } from '../modules/custom-modules/index.js'
import { createLayoutsRouter } from '../modules/layouts/layouts.routes.js'
import { createProjectReadsRouter } from '../modules/projects/project-reads.routes.js'
import { createMilestonePromotionRouter } from '../modules/projects/milestone-promotion.routes.js'
import { createMemberDirectoryRouter } from '../modules/projects/member-directory.routes.js'
import { createProjectsRouter } from '../modules/projects/projects.routes.js'
import { createTenantsRouter } from '../modules/tenants/tenants.routes.js'
import { createRuntimeRouter } from '../modules/runtime/index.js'
import { createWorkStructureRouter } from '../modules/work-structure/work-structure.routes.js'
import {
  createProjectCustomFieldsRouter,
  createProjectCustomFieldValuesRouter,
} from '../modules/custom-fields/index.js'
import { createIssueWithTemplate } from '../modules/templates/issue-templates.controller.js'
import { createTemplatesRouter } from '../modules/templates/templates.routes.js'
import { createAutomationInternalRouter } from '../modules/automation/automation.internal-routes.js'
import { createTeamCycleSchedulerRouter } from '../modules/work-structure/team-cycle-scheduler.internal-routes.js'
import { createTeamTriageSchedulerRouter } from '../modules/work-structure/team-triage-scheduler.internal-routes.js'
import { createStatusUpdateFeedRouter } from '../modules/coordination/status-update-feed.routes.js'
import { createCoordinationInternalRouter } from '../modules/coordination/coordination.internal-routes.js'
import { createTeamsInternalRouter } from '../modules/teams/teams.internal-routes.js'
import { createDocsTeamspacesInternalRouter } from '../modules/docs/docs.teamspaces.internal-routes.js'
import { createExportsRouter } from '../modules/exports/index.js'
import { createImportsRouter } from '../modules/imports/index.js'
import { mountApiExtensions } from '../extensions/mount.js'
import {
  createIntegrationInternalRouter,
  createIntegrationRouter,
} from '../modules/integration/index.js'
import { createMetricsInternalRouter } from '../modules/metrics/index.js'
import {
  createWebhooksInternalRouter,
  createWebhooksRouter,
} from '../modules/webhooks/index.js'
import { createWorkflowsRouter } from '../modules/workflows/workflows.routes.js'
import { createActivityRouter } from '../modules/collaboration/activity.routes.js'
import { createReactionsRouter } from '../modules/reactions/reactions.routes.js'
import { createFollowersRouter } from '../modules/collaboration/followers.routes.js'
import { createDiscussionsRouter } from '../modules/discussions/discussions.routes.js'
import {
  createInitiativesRouter,
  createProjectInitiativesRouter,
} from '../modules/initiatives/index.js'
import {
  createOrganizationDeploymentsRouter,
  createOrganizationReleasesRouter,
  createPublicChangelogRouter,
  createDeploymentsRouter,
  createReleasesRouter,
  createReleaseUnitsRouter,
} from '../modules/releases/index.js'
import {
  createResourcePinsRouter,
  createSavedViewsRouter,
  createStatusUpdatesRouter,
} from '../modules/coordination/index.js'
import {
  createSoftwareRouter,
  createKnowledgeRouter,
  createReconciliationRouter,
} from '../modules/software/index.js'
import {
  createBehaviourRouter,
  createDailyReviewInternalRouter,
  createDailyReviewRouter,
} from '../modules/behaviour/index.js'
import { createGlossaryRouter } from '../modules/glossary/index.js'
import { createSoftwareInternalRouter } from '../modules/software/software.internal-routes.js'
import {
  createPlansRouter,
  createPlanDocumentsRouter,
} from '../modules/plans/index.js'
import {
  createDocsRouter,
  createOrganizationDocsRouter,
} from '../modules/docs/index.js'
import { createPlanArtifactsRouter } from '../modules/plan-artifacts/plan-artifacts.routes.js'
import { createRecordAttachmentsRouter } from '../modules/record-attachments/index.js'
import {
  createAttachmentLinksRouter,
  createClientGrantsRouter,
} from '../modules/portal/index.js'
import { createPortalRouter } from '../modules/portal/portal.routes.js'
import { requireContactPortalAccess } from '../modules/portal/portal-auth.js'
import { createHomeDashboardRouter } from '../modules/home-dashboard/index.js'
import { createDashboardLayoutsRouter } from '../modules/dashboard-layouts/index.js'
import {
  createPlatformStatisticsRouter,
  createStatisticsRouter,
} from '../modules/statistics/index.js'
import { createSuggestionsRouter } from '../modules/suggestions/index.js'
import {
  createTeamsRouter,
  createWorkspaceUsersRouter,
} from '../modules/teams/index.js'
import { createLinearCompatRouter } from '../modules/linear-compat/index.js'
import type { TeamEntitlementResolver } from '@876/projects/providers'
import { createDocsTeamspacesRouter } from '../modules/docs/docs.teamspaces.routes.js'

export function buildRoutes(
  options: { teamEntitlements?: TeamEntitlementResolver } = {}
) {
  const router = Router()
  // Keep the original routes available while clients move to the Runs namespace.
  // The same routers enforce the same authorization and validation on both paths.
  const runsRouter = Router({ mergeParams: true })
  runsRouter.use((req, _res, next) => {
    req.url = `/delivery${req.url}`
    next()
  })
  runsRouter.use(createRunsRouter())
  runsRouter.use(createHistoricalReconciliationRouter())
  runsRouter.use(createHarnessSessionRouter())
  runsRouter.use(createAgentSessionRouter())
  runsRouter.use(createAgentCaptureRouter())
  runsRouter.use(createAiCatalogRouter())
  runsRouter.use(createRunTaskRouter())
  router.use('/v1/organizations/:organizationId/runs', runsRouter)
  // Cloud agents sign in with a handoff key, never with a service token.
  router.use('/handoff', createHandoffAgentRouter())
  router.use(createLocalAuthRouter())
  router.use(createAuthMethodsRouter())
  router.use(createServiceTokenRouter())
  router.use('/v1/platform', createPlatformStatisticsRouter())
  router.use('/v1/platform', createPlatformAiCatalogRouter())
  router.use('/v1/host', createHostServicesRouter())
  router.use(
    '/v1/organizations/:organizationId/teams',
    createTeamsRouter(options.teamEntitlements)
  )
  router.use(
    '/v1/organizations/:organizationId/workspace-users',
    createWorkspaceUsersRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/docs/teamspaces',
    createDocsTeamspacesRouter(options.teamEntitlements)
  )
  router.use('/v1/organizations/:organizationId', createModuleStateRouter())
  router.use('/v1/organizations/:organizationId', createAppFrameRouter())
  router.use('/v1/organizations/:organizationId/issue-intake', createIssueIntakeRouter())
  router.use('/v1/organizations/:organizationId/announcements', createWorkspaceAnnouncementsRouter())
  router.use(createReconciliationRouter())
  router.use('/v1/organizations/:organizationId', createGuidanceRouter())
  router.use('/v1/organizations/:organizationId', createPreferencesRouter())
  router.use(
    '/v1/organizations/:organizationId',
    createDashboardLayoutsRouter()
  )
  router.use('/v1/organizations/:organizationId', createReviewsRouter())
  router.use(
    '/v1/organizations/:organizationId',
    createAgentConfigurationRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/plans',
    createPlansRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/plans',
    createPlanDocumentsRouter()
  )
  router.use(createGitHubWebhookRouter())
  router.use('/v1/organizations/:organizationId', createCodeRouter())
  router.use('/v1/tenants', createTenantsRouter())
  router.use(
    '/v1/organizations/:organizationId/projects',
    createProjectReadsRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/projects',
    createProjectsRouter()
  )
  router.use('/v1/organizations/:organizationId/milestone-promotions', createMilestonePromotionRouter())
  router.use(
    '/v1/organizations/:organizationId/issues',
    createIssueTracesRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/issues',
    createIssuesRouter(undefined, createIssueWithTemplate)
  )
  router.use('/v1/organizations/:organizationId/members', createMemberDirectoryRouter())
  router.use('/v1/organizations/:organizationId/labels', createLabelsRouter())
  router.use(
    '/v1/organizations/:organizationId/captures',
    createCapturesRouter()
  )
  router.use(
    '/v1/organizations/:organizationId',
    createDevelopmentLinksRouter()
  )
  router.use(
    '/v1/organizations/:organizationId',
    createExternalWorkItemsRouter()
  )
  router.use('/v1/organizations/:organizationId', createRunsRouter())
  router.use('/v1/organizations/:organizationId', createRuntimeRouter())
  router.use(
    '/v1/organizations/:organizationId',
    createHistoricalReconciliationRouter()
  )
  router.use('/v1/organizations/:organizationId', createHomeDashboardRouter())
  router.use('/v1/organizations/:organizationId', createStatisticsRouter())
  router.use('/v1/organizations/:organizationId', createSuggestionsRouter())
  router.use('/v1/organizations/:organizationId', createHarnessSessionRouter())
  router.use('/v1/organizations/:organizationId', createAgentSessionRouter())
  router.use('/v1/organizations/:organizationId', createWorkHandoffsRouter())
  router.use('/v1/organizations/:organizationId', createAgentCaptureRouter())
  router.use('/v1/organizations/:organizationId', createAiCatalogRouter())
  router.use('/v1/organizations/:organizationId', createRunTaskRouter())
  router.use('/v1/organizations/:organizationId', createCalendarRouter())
  router.use('/v1/organizations/:organizationId', createTimeRouter())
  router.use('/v1/organizations/:organizationId', createFinanceRouter())
  router.use('/v1/organizations/:organizationId', createReportsRouter())
  router.use('/v1/organizations/:organizationId', createWorkStructureRouter())
  router.use(
    '/v1/organizations/:organizationId',
    createProjectCustomFieldsRouter()
  )
  router.use('/v1/organizations/:organizationId', createLayoutsRouter())
  router.use('/v1/organizations/:organizationId', createCustomModulesRouter())
  router.use(
    '/v1/organizations/:organizationId/projects',
    createProjectCustomFieldValuesRouter()
  )
  router.use('/v1/organizations/:organizationId', createTemplatesRouter())
  router.use('/v1/organizations/:organizationId', createAutomationRouter())
  router.use('/v1/organizations/:organizationId', createWebhooksRouter())
  router.use('/v1/organizations/:organizationId', createWorkflowsRouter())
  router.use(
    '/v1/organizations/:organizationId/followers',
    createFollowersRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/reactions',
    createReactionsRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/projects',
    createActivityRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/discussions',
    createDiscussionsRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/updates',
    createStatusUpdatesRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/resources',
    createResourcePinsRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/releases',
    createReleasesRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/release-units',
    createReleaseUnitsRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/deployments',
    createDeploymentsRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/deployments',
    createOrganizationDeploymentsRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/releases',
    createOrganizationReleasesRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/initiatives/:projectId/updates',
    createStatusUpdatesRouter('initiative')
  )
  router.use(
    '/v1/organizations/:organizationId/initiatives/:projectId/resources',
    createResourcePinsRouter('initiative')
  )
  router.use(
    '/v1/organizations/:organizationId/initiatives',
    createInitiativesRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/initiatives',
    createProjectInitiativesRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/views',
    createSavedViewsRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/list-views',
    createListViewsRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/software-entities',
    createSoftwareRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId',
    createKnowledgeRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/behaviour-changes',
    createBehaviourRouter()
  )
  router.use('/v1/organizations/:organizationId', createDailyReviewRouter())
  router.use('/v1/organizations/:organizationId', createGlossaryRouter())
  router.use(
    '/v1/organizations/:organizationId/docs',
    createOrganizationDocsRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/docs',
    createDocsRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/plan-artifacts',
    createPlanArtifactsRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/client-grants',
    createClientGrantsRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/attachment-links',
    createAttachmentLinksRouter()
  )
  router.use(
    '/v1/organizations/:organizationId/record-attachments',
    createRecordAttachmentsRouter()
  )
  router.use(
    '/portal/organizations/:organizationId/projects/:projectId',
    createPortalRouter()
  )
  const portalAuthorUserId = process.env.PROJECTS_PORTAL_AUTHOR_USER_ID?.trim()
  if (portalAuthorUserId) {
    router.use(
      '/portal/organizations/:organizationId/x/client-portal/projects/:projectId',
      createPortalRouter([
        requireContactPortalAccess(
          createContactProjectAccessResolver({ billing: customersBilling }),
          portalAuthorUserId
        ),
        requireModules('client-portal'),
      ])
    )
  }
  router.use('/public/changelog', createPublicChangelogRouter())
  router.use('/internal', createIssueRetentionInternalRouter())
  router.use('/internal', createIssueAutoCloseInternalRouter())
  router.use('/internal', createAutomationInternalRouter())
  router.use('/internal', createTeamCycleSchedulerRouter())
  router.use('/internal', createTeamTriageSchedulerRouter())
  router.use('/v1/organizations/:organizationId/status-update-feed', createStatusUpdateFeedRouter())
  router.use('/internal', createCoordinationInternalRouter())
  router.use('/internal', createTeamsInternalRouter())
  router.use('/internal', createDocsTeamspacesInternalRouter())
  router.use('/internal', createDeliveryRecoveryInternalRouter())
  router.use('/internal', createIntegrationInternalRouter())
  router.use('/internal', createWebhooksInternalRouter())
  router.use('/internal', createMetricsInternalRouter())
  router.use('/internal', createAgentCaptureInternalRouter())
  router.use('/internal', createSoftwareInternalRouter())
  router.use('/internal', createDailyReviewInternalRouter())
  router.use('/internal', createAiCatalogInternalRouter())
  router.use('/v1/integration', createIntegrationRouter())
  router.use(createLinearCompatRouter())
  router.use(
    '/v1/organizations/:organizationId/import-jobs',
    createImportsRouter()
  )
  router.use('/v1/organizations/:organizationId/exports', createExportsRouter())
  const customersHelpers = {
    requireInternalKey,
    requireModules,
    authorizeProjectsScope,
    createRouter: () => Router({ mergeParams: true }),
  }
  router.use(
    '/v1/organizations/:organizationId/x/customers',
    requireInternalKey,
    createCustomersRouter(customersHelpers, {
      billing: customersBilling,
      storage: customersStorage,
    })
  )
  router.use(
    '/portal/organizations/:organizationId/x/customers',
    createCustomersPortalApiRouter({ billing: customersBilling }).create(
      customersHelpers
    )
  )
  router.use(
    '/v1/organizations/:organizationId/x/delivery-library',
    requireInternalKey,
    createDeliveryLibraryRouter(customersHelpers, {
      billing: deliveryLibraryBilling,
    })
  )
  // Named build-time slots; the Community manifest is empty, so nothing is mounted.
  mountApiExtensions(router)

  return router
}
