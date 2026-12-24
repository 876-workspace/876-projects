import type { TeamEntitlementResolver } from '@876/projects/providers'
import type { CustomersRouterHelpers } from '../modules/customers/kernel/host.js'
import type { DeliveryLibraryRouterHelpers } from '../modules/delivery-library/delivery-library.routes.js'
import { requireModules } from './module-access.js'

/**
 * One loader for each mounted router. The import stays inside the loader, so
 * that a module runs only when a request first reaches its router.
 */
export const activityRouter = async () =>
  (
    await import('../modules/collaboration/activity.routes.js')
  ).createActivityRouter()

export const agentCaptureInternalRouter = async () =>
  (
    await import('../modules/agent-capture/agent-capture.internal-routes.js')
  ).createAgentCaptureInternalRouter()

export const agentCaptureRouter = async () =>
  (
    await import('../modules/agent-capture/agent-capture.routes.js')
  ).createAgentCaptureRouter()

export const agentConfigurationRouter = async () =>
  (
    await import('../modules/agent-configuration/agent-configuration.routes.js')
  ).createAgentConfigurationRouter()

export const agentSessionRouter = async () =>
  (
    await import('../modules/agent-sessions/agent-session.routes.js')
  ).createAgentSessionRouter()

export const aiCatalogInternalRouter = async () =>
  (
    await import('../modules/ai-catalog/ai-catalog.internal-routes.js')
  ).createAiCatalogInternalRouter()

export const aiCatalogRouter = async () =>
  (
    await import('../modules/ai-catalog/ai-catalog.routes.js')
  ).createAiCatalogRouter()

export const attachmentLinksRouter = async () =>
  (
    await import('../modules/portal/attachment-links.routes.js')
  ).createAttachmentLinksRouter()

export const authMethodsRouter = async () =>
  (
    await import('../modules/local-access/auth-methods.routes.js')
  ).createAuthMethodsRouter()

export const automationInternalRouter = async () =>
  (
    await import('../modules/automation/automation.internal-routes.js')
  ).createAutomationInternalRouter()

export const automationRouter = async () =>
  (
    await import('../modules/automation/automation.routes.js')
  ).createAutomationRouter()

export const behaviourRouter = async () =>
  (
    await import('../modules/behaviour/behaviour.routes.js')
  ).createBehaviourRouter()

export const calendarRouter = async () =>
  (
    await import('../modules/calendar/calendar.routes.js')
  ).createCalendarRouter()

export const capturesRouter = async () =>
  (
    await import('../modules/captures/captures.routes.js')
  ).createCapturesRouter()

export const clientGrantsRouter = async () =>
  (
    await import('../modules/portal/client-grants.routes.js')
  ).createClientGrantsRouter()

export const codeRouter = async () =>
  (await import('../modules/code/code.routes.js')).createCodeRouter()

export const coordinationInternalRouter = async () =>
  (
    await import('../modules/coordination/coordination.internal-routes.js')
  ).createCoordinationInternalRouter()

export const customModulesRouter = async () =>
  (
    await import('../modules/custom-modules/custom-modules.routes.js')
  ).createCustomModulesRouter()

export const dailyReviewInternalRouter = async () =>
  (
    await import('../modules/behaviour/daily-review.routes.js')
  ).createDailyReviewInternalRouter()

export const dailyReviewRouter = async () =>
  (
    await import('../modules/behaviour/daily-review.routes.js')
  ).createDailyReviewRouter()

export const deliveryRecoveryInternalRouter = async () =>
  (
    await import('../modules/delivery/delivery.recovery-routes.js')
  ).createDeliveryRecoveryInternalRouter()

export const deliveryRouter = async () =>
  (
    await import('../modules/delivery/delivery.routes.js')
  ).createDeliveryRouter()

export const deploymentsRouter = async () =>
  (
    await import('../modules/releases/releases.routes.js')
  ).createDeploymentsRouter()

export const developmentLinksRouter = async () =>
  (
    await import('../modules/development-links/development-links.routes.js')
  ).createDevelopmentLinksRouter()

export const discussionsRouter = async () =>
  (
    await import('../modules/discussions/discussions.routes.js')
  ).createDiscussionsRouter()

export const docsRouter = async () =>
  (await import('../modules/docs/docs.routes.js')).createDocsRouter()

export const docsTeamspacesInternalRouter = async () =>
  (
    await import('../modules/docs/docs.teamspaces.internal-routes.js')
  ).createDocsTeamspacesInternalRouter()

export const docsTeamspacesRouter =
  (entitlements?: TeamEntitlementResolver) => async () =>
    (
      await import('../modules/docs/docs.teamspaces.routes.js')
    ).createDocsTeamspacesRouter(entitlements)

export const exportsRouter = async () =>
  (await import('../modules/exports/exports.routes.js')).createExportsRouter()

export const externalWorkItemsRouter = async () =>
  (
    await import('../modules/external-work-items/external-work-items.routes.js')
  ).createExternalWorkItemsRouter()

export const financeRouter = async () =>
  (await import('../modules/finance/finance.routes.js')).createFinanceRouter()

export const followersRouter = async () =>
  (
    await import('../modules/collaboration/followers.routes.js')
  ).createFollowersRouter()

export const gitHubWebhookRouter = async () =>
  (await import('../modules/code/code.routes.js')).createGitHubWebhookRouter()

export const glossaryRouter = async () =>
  (
    await import('../modules/glossary/glossary.routes.js')
  ).createGlossaryRouter()

export const guidanceRouter = async () =>
  (
    await import('../modules/guidance/guidance.routes.js')
  ).createGuidanceRouter()

export const handoffAgentRouter = async () =>
  (
    await import('../modules/work-handoffs/work-handoffs.agent-routes.js')
  ).createHandoffAgentRouter()

export const harnessSessionRouter = async () =>
  (
    await import('../modules/harness-sessions/harness-session.routes.js')
  ).createHarnessSessionRouter()

export const historicalReconciliationRouter = async () =>
  (
    await import('../modules/delivery/delivery.historical-routes.js')
  ).createHistoricalReconciliationRouter()

export const homeDashboardRouter = async () =>
  (
    await import('../modules/home-dashboard/home-dashboard.routes.js')
  ).createHomeDashboardRouter()

export const hostServicesRouter = async () =>
  (await import('../modules/host-services/index.js')).createHostServicesRouter()

export const importsRouter = async () =>
  (await import('../modules/imports/imports.routes.js')).createImportsRouter()

export const initiativesRouter = async () =>
  (
    await import('../modules/initiatives/initiatives.routes.js')
  ).createInitiativesRouter()

export const integrationInternalRouter = async () =>
  (
    await import('../modules/integration/integration.routes.js')
  ).createIntegrationInternalRouter()

export const integrationRouter = async () =>
  (
    await import('../modules/integration/integration.routes.js')
  ).createIntegrationRouter()

export const issueAutoCloseInternalRouter = async () =>
  (
    await import('../modules/issues/issue-auto-close.internal-routes.js')
  ).createIssueAutoCloseInternalRouter()

export const issueIntakeRouter = async () =>
  (await import('../modules/issue-intake/index.js')).createIssueIntakeRouter()

export const issueRetentionInternalRouter = async () =>
  (
    await import('../modules/issues/issue-retention.internal-routes.js')
  ).createIssueRetentionInternalRouter()

export const issueTracesRouter = async () =>
  (
    await import('../modules/issues/issue-traces.routes.js')
  ).createIssueTracesRouter()

export const knowledgeRouter = async () =>
  (
    await import('../modules/software/knowledge.routes.js')
  ).createKnowledgeRouter()

export const labelsRouter = async () =>
  (await import('../modules/labels/labels.routes.js')).createLabelsRouter()

export const layoutsRouter = async () =>
  (await import('../modules/layouts/layouts.routes.js')).createLayoutsRouter()

export const linearCompatRouter = async () =>
  (
    await import('../modules/linear-compat/linear-compat.routes.js')
  ).createLinearCompatRouter()

export const localAuthRouter = async () =>
  (
    await import('../modules/local-access/local-access.routes.js')
  ).createLocalAuthRouter()

export const memberDirectoryRouter = async () =>
  (
    await import('../modules/projects/member-directory.routes.js')
  ).createMemberDirectoryRouter()

export const metricsInternalRouter = async () =>
  (
    await import('../modules/metrics/metrics.internal-routes.js')
  ).createMetricsInternalRouter()

export const milestonePromotionRouter = async () =>
  (
    await import('../modules/projects/milestone-promotion.routes.js')
  ).createMilestonePromotionRouter()

export const moduleStateRouter = async () =>
  (
    await import('../modules/module-state/module-state.routes.js')
  ).createModuleStateRouter()

export const organizationDeploymentsRouter = async () =>
  (
    await import('../modules/releases/releases.routes.js')
  ).createOrganizationDeploymentsRouter()

export const organizationDocsRouter = async () =>
  (
    await import('../modules/docs/docs.routes.js')
  ).createOrganizationDocsRouter()

export const organizationReleasesRouter = async () =>
  (
    await import('../modules/releases/releases.routes.js')
  ).createOrganizationReleasesRouter()

export const planArtifactsRouter = async () =>
  (
    await import('../modules/plan-artifacts/plan-artifacts.routes.js')
  ).createPlanArtifactsRouter()

export const planDocumentsRouter = async () =>
  (await import('../modules/plans/plans.routes.js')).createPlanDocumentsRouter()

export const plansRouter = async () =>
  (await import('../modules/plans/plans.routes.js')).createPlansRouter()

export const platformAiCatalogRouter = async () =>
  (
    await import('../modules/ai-catalog/ai-catalog.platform-routes.js')
  ).createPlatformAiCatalogRouter()

export const platformStatisticsRouter = async () =>
  (
    await import('../modules/statistics/platform-statistics.routes.js')
  ).createPlatformStatisticsRouter()

export const preferencesRouter = async () =>
  (
    await import('../modules/preferences/preferences.routes.js')
  ).createPreferencesRouter()

export const projectCustomFieldValuesRouter = async () =>
  (
    await import('../modules/custom-fields/project-custom-fields.routes.js')
  ).createProjectCustomFieldValuesRouter()

export const projectCustomFieldsRouter = async () =>
  (
    await import('../modules/custom-fields/project-custom-fields.routes.js')
  ).createProjectCustomFieldsRouter()

export const projectInitiativesRouter = async () =>
  (
    await import('../modules/initiatives/initiatives.routes.js')
  ).createProjectInitiativesRouter()

export const projectReadsRouter = async () =>
  (
    await import('../modules/projects/project-reads.routes.js')
  ).createProjectReadsRouter()

export const projectsRouter = async () =>
  (
    await import('../modules/projects/projects.routes.js')
  ).createProjectsRouter()

export const publicChangelogRouter = async () =>
  (
    await import('../modules/releases/releases.routes.js')
  ).createPublicChangelogRouter()

export const reactionsRouter = async () =>
  (
    await import('../modules/reactions/reactions.routes.js')
  ).createReactionsRouter()

export const reconciliationRouter = async () =>
  (
    await import('../modules/software/software.obligation-routes.js')
  ).createReconciliationRouter()

export const recordAttachmentsRouter = async () =>
  (
    await import('../modules/record-attachments/record-attachments.routes.js')
  ).createRecordAttachmentsRouter()

export const releaseUnitsRouter = async () =>
  (
    await import('../modules/releases/releases.routes.js')
  ).createReleaseUnitsRouter()

export const releasesRouter = async () =>
  (
    await import('../modules/releases/releases.routes.js')
  ).createReleasesRouter()

export const reportsRouter = async () =>
  (await import('../modules/reports/reports.routes.js')).createReportsRouter()

export const resourcePinsRouter = (subject?: 'initiative') => async () =>
  (
    await import('../modules/coordination/coordination.routes.js')
  ).createResourcePinsRouter(subject)

export const reviewsRouter = async () =>
  (await import('../modules/reviews/reviews.routes.js')).createReviewsRouter()

export const runTaskRouter = async () =>
  (
    await import('../modules/run-tasks/run-task.routes.js')
  ).createRunTaskRouter()

export const runtimeRouter = async () =>
  (await import('../modules/runtime/runtime.routes.js')).createRuntimeRouter()

export const savedViewsRouter = async () =>
  (
    await import('../modules/coordination/coordination.routes.js')
  ).createSavedViewsRouter()

export const serviceTokenRouter = async () =>
  (
    await import('../modules/host-services/service-token.routes.js')
  ).createServiceTokenRouter()

export const softwareInternalRouter = async () =>
  (
    await import('../modules/software/software.internal-routes.js')
  ).createSoftwareInternalRouter()

export const softwareRouter = async () =>
  (
    await import('../modules/software/software.routes.js')
  ).createSoftwareRouter()

export const statisticsRouter = async () =>
  (
    await import('../modules/statistics/statistics.routes.js')
  ).createStatisticsRouter()

export const statusUpdateFeedRouter = async () =>
  (
    await import('../modules/coordination/status-update-feed.routes.js')
  ).createStatusUpdateFeedRouter()

export const statusUpdatesRouter = (subject?: 'initiative') => async () =>
  (
    await import('../modules/coordination/coordination.routes.js')
  ).createStatusUpdatesRouter(subject)

export const suggestionsRouter = async () =>
  (
    await import('../modules/suggestions/suggestions.routes.js')
  ).createSuggestionsRouter()

export const teamCycleSchedulerRouter = async () =>
  (
    await import('../modules/work-structure/team-cycle-scheduler.internal-routes.js')
  ).createTeamCycleSchedulerRouter()

export const teamTriageSchedulerRouter = async () =>
  (
    await import('../modules/work-structure/team-triage-scheduler.internal-routes.js')
  ).createTeamTriageSchedulerRouter()

export const teamsInternalRouter = async () =>
  (
    await import('../modules/teams/teams.internal-routes.js')
  ).createTeamsInternalRouter()

export const teamsRouter =
  (entitlements?: TeamEntitlementResolver) => async () =>
    (await import('../modules/teams/teams.routes.js')).createTeamsRouter(
      entitlements
    )

export const templatesRouter = async () =>
  (
    await import('../modules/templates/templates.routes.js')
  ).createTemplatesRouter()

export const tenantsRouter = async () =>
  (await import('../modules/tenants/tenants.routes.js')).createTenantsRouter()

export const timeRouter = async () =>
  (await import('../modules/time/time.routes.js')).createTimeRouter()

export const webhooksInternalRouter = async () =>
  (
    await import('../modules/webhooks/webhooks.routes.js')
  ).createWebhooksInternalRouter()

export const workHandoffsRouter = async () =>
  (
    await import('../modules/work-handoffs/work-handoffs.routes.js')
  ).createWorkHandoffsRouter()

export const workStructureRouter = async () =>
  (
    await import('../modules/work-structure/work-structure.routes.js')
  ).createWorkStructureRouter()

export const workflowsRouter = async () =>
  (
    await import('../modules/workflows/workflows.routes.js')
  ).createWorkflowsRouter()

export const workspaceAnnouncementsRouter = async () =>
  (
    await import('../modules/workspace-announcements/index.js')
  ).createWorkspaceAnnouncementsRouter()

export const identitySessionRouter = async () =>
  (
    await import('../modules/auth/session.routes.js')
  ).createIdentitySessionRouter()

export const authRouter = async () =>
  (await import('../modules/host-services/auth.routes.js')).createAuthRouter()

export const localStorageRouter = async () =>
  (
    await import('../modules/local-access/local-access.routes.js')
  ).createLocalStorageRouter()

export const readinessRouter = async () =>
  (await import('../modules/health/health.routes.js')).createReadinessRouter()

export const issuesRouter = async () => {
  const { createIssuesRouter } =
    await import('../modules/issues/issues.routes.js')
  const { createIssueWithTemplate } =
    await import('../modules/templates/issue-templates.controller.js')
  return createIssuesRouter(undefined, createIssueWithTemplate)
}

/** Without an author this is the Community portal; with one, a contact's. */
export const portalRouter = (contactAuthorUserId?: string) => async () => {
  const { createPortalRouter } =
    await import('../modules/portal/portal.routes.js')
  if (!contactAuthorUserId) return createPortalRouter()
  const { requireContactPortalAccess } =
    await import('../modules/portal/portal-auth.js')
  const { createContactProjectAccessResolver } =
    await import('../modules/customers/contact-project-access.js')
  const { customersBilling } =
    await import('../modules/customers/provider-capabilities.js')
  return createPortalRouter([
    requireContactPortalAccess(
      createContactProjectAccessResolver({ billing: customersBilling }),
      contactAuthorUserId
    ),
    requireModules('client-portal'),
  ])
}

export const customersRouter =
  (helpers: CustomersRouterHelpers) => async () => {
    const { createCustomersRouter } =
      await import('../modules/customers/customers.routes.js')
    const { customersBilling, customersStorage } =
      await import('../modules/customers/provider-capabilities.js')
    return createCustomersRouter(helpers, {
      billing: customersBilling,
      storage: customersStorage,
    })
  }

export const customersPortalApiRouter =
  (helpers: CustomersRouterHelpers) => async () => {
    const { createCustomersPortalApiRouter } =
      await import('../modules/customers/contact-portal.routes.js')
    const { customersBilling } =
      await import('../modules/customers/provider-capabilities.js')
    return createCustomersPortalApiRouter({ billing: customersBilling }).create(
      helpers
    )
  }

export const deliveryLibraryRouter =
  (helpers: DeliveryLibraryRouterHelpers) => async () => {
    const { createDeliveryLibraryRouter } =
      await import('../modules/delivery-library/delivery-library.routes.js')
    const { deliveryLibraryBilling } =
      await import('../modules/delivery-library/provider-capabilities.js')
    return createDeliveryLibraryRouter(helpers, {
      billing: deliveryLibraryBilling,
    })
  }
