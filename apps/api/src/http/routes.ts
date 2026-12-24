import { Router } from 'express'
import type { TeamEntitlementResolver } from '@876/projects/providers'
import { requireInternalKey } from './internal-auth.js'
import { lazyRouter } from './lazy-router.js'
import { claims } from './route-claims.js'
import { requireModules } from './module-access.js'
import { authorizeProjectsScope } from './scoped-auth.js'
import { mountApiExtensions } from '../extensions/mount.js'
import {
  activityRouter,
  agentCaptureInternalRouter,
  agentCaptureRouter,
  agentConfigurationRouter,
  agentSessionRouter,
  aiCatalogInternalRouter,
  aiCatalogRouter,
  attachmentLinksRouter,
  authMethodsRouter,
  automationInternalRouter,
  automationRouter,
  behaviourRouter,
  calendarRouter,
  capturesRouter,
  clientGrantsRouter,
  codeRouter,
  coordinationInternalRouter,
  customModulesRouter,
  customersPortalApiRouter,
  customersRouter,
  dailyReviewInternalRouter,
  dailyReviewRouter,
  deliveryLibraryRouter,
  deliveryRecoveryInternalRouter,
  deliveryRouter,
  deploymentsRouter,
  developmentLinksRouter,
  discussionsRouter,
  docsRouter,
  docsTeamspacesInternalRouter,
  docsTeamspacesRouter,
  exportsRouter,
  externalWorkItemsRouter,
  financeRouter,
  followersRouter,
  gitHubWebhookRouter,
  glossaryRouter,
  guidanceRouter,
  handoffAgentRouter,
  harnessSessionRouter,
  historicalReconciliationRouter,
  homeDashboardRouter,
  hostServicesRouter,
  importsRouter,
  initiativesRouter,
  integrationInternalRouter,
  integrationRouter,
  issueAutoCloseInternalRouter,
  issueIntakeRouter,
  issueRetentionInternalRouter,
  issueTracesRouter,
  issuesRouter,
  knowledgeRouter,
  labelsRouter,
  layoutsRouter,
  linearCompatRouter,
  localAuthRouter,
  memberDirectoryRouter,
  metricsInternalRouter,
  milestonePromotionRouter,
  moduleStateRouter,
  organizationDeploymentsRouter,
  organizationDocsRouter,
  organizationReleasesRouter,
  planArtifactsRouter,
  planDocumentsRouter,
  plansRouter,
  platformAiCatalogRouter,
  platformStatisticsRouter,
  portalRouter,
  preferencesRouter,
  projectCustomFieldValuesRouter,
  projectCustomFieldsRouter,
  projectInitiativesRouter,
  projectReadsRouter,
  projectsRouter,
  publicChangelogRouter,
  reactionsRouter,
  reconciliationRouter,
  recordAttachmentsRouter,
  releaseUnitsRouter,
  releasesRouter,
  reportsRouter,
  resourcePinsRouter,
  reviewsRouter,
  runTaskRouter,
  runtimeRouter,
  savedViewsRouter,
  serviceTokenRouter,
  softwareInternalRouter,
  softwareRouter,
  statisticsRouter,
  statusUpdateFeedRouter,
  statusUpdatesRouter,
  suggestionsRouter,
  teamCycleSchedulerRouter,
  teamTriageSchedulerRouter,
  teamsInternalRouter,
  teamsRouter,
  templatesRouter,
  tenantsRouter,
  timeRouter,
  webhooksInternalRouter,
  workHandoffsRouter,
  workStructureRouter,
  workflowsRouter,
  workspaceAnnouncementsRouter,
} from './route-modules.js'

/**
 * Every module router is mounted lazily, so that a new instance imports only
 * what its first request reaches. A mount shared by several routers lists the
 * paths each one answers; `lazy-routes.test.ts` checks the list against the
 * router.
 */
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
  runsRouter.use(lazyRouter(deliveryRouter, claims.delivery))
  runsRouter.use(
    lazyRouter(historicalReconciliationRouter, claims.historicalReconciliation)
  )
  runsRouter.use(lazyRouter(harnessSessionRouter, claims.harnessSession))
  runsRouter.use(lazyRouter(agentSessionRouter, claims.agentSession))
  runsRouter.use(lazyRouter(agentCaptureRouter, claims.agentCapture))
  runsRouter.use(lazyRouter(aiCatalogRouter, claims.aiCatalog))
  runsRouter.use(lazyRouter(runTaskRouter, claims.runTask))
  router.use('/v1/organizations/:organizationId/runs', runsRouter)
  // Cloud agents sign in with a handoff key, never with a service token.
  router.use('/handoff', lazyRouter(handoffAgentRouter))
  router.use(lazyRouter(localAuthRouter, claims.localAuth))
  router.use(lazyRouter(authMethodsRouter, claims.authMethods))
  router.use(lazyRouter(serviceTokenRouter, claims.serviceToken))
  router.use(
    '/v1/platform',
    lazyRouter(platformStatisticsRouter, claims.platformStatistics)
  )
  router.use(
    '/v1/platform',
    lazyRouter(platformAiCatalogRouter, claims.platformAiCatalog)
  )
  router.use('/v1/host', lazyRouter(hostServicesRouter))
  router.use(
    '/v1/organizations/:organizationId/teams',
    lazyRouter(teamsRouter(options.teamEntitlements))
  )
  router.use(
    '/v1/organizations/:organizationId/docs/teamspaces',
    lazyRouter(docsTeamspacesRouter(options.teamEntitlements))
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(moduleStateRouter, claims.moduleState)
  )
  router.use(
    '/v1/organizations/:organizationId/issue-intake',
    lazyRouter(issueIntakeRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/announcements',
    lazyRouter(workspaceAnnouncementsRouter)
  )
  router.use(lazyRouter(reconciliationRouter, claims.reconciliation))
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(guidanceRouter, claims.guidance)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(preferencesRouter, claims.preferences)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(reviewsRouter, claims.reviews)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(agentConfigurationRouter, claims.agentConfiguration)
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/plans',
    lazyRouter(plansRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/plans',
    lazyRouter(planDocumentsRouter)
  )
  router.use(lazyRouter(gitHubWebhookRouter, claims.gitHubWebhook))
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(codeRouter, claims.code)
  )
  router.use('/v1/tenants', lazyRouter(tenantsRouter))
  // Mounted first so `/portfolio` is not captured by `/:projectId`.
  router.use(
    '/v1/organizations/:organizationId/projects',
    lazyRouter(projectReadsRouter, claims.projectReads)
  )
  router.use(
    '/v1/organizations/:organizationId/projects',
    lazyRouter(projectsRouter, claims.projects)
  )
  router.use(
    '/v1/organizations/:organizationId/milestone-promotions',
    lazyRouter(milestonePromotionRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/issues',
    lazyRouter(issueTracesRouter, claims.issueTraces)
  )
  router.use(
    '/v1/organizations/:organizationId/issues',
    lazyRouter(issuesRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/members',
    lazyRouter(memberDirectoryRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/labels',
    lazyRouter(labelsRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/captures',
    lazyRouter(capturesRouter)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(developmentLinksRouter, claims.developmentLinks)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(externalWorkItemsRouter, claims.externalWorkItems)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(deliveryRouter, claims.delivery)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(runtimeRouter, claims.runtime)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(historicalReconciliationRouter, claims.historicalReconciliation)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(homeDashboardRouter, claims.homeDashboard)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(statisticsRouter, claims.statistics)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(suggestionsRouter, claims.suggestions)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(harnessSessionRouter, claims.harnessSession)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(agentSessionRouter, claims.agentSession)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(workHandoffsRouter, claims.workHandoffs)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(agentCaptureRouter, claims.agentCapture)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(aiCatalogRouter, claims.aiCatalog)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(runTaskRouter, claims.runTask)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(calendarRouter, claims.calendar)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(timeRouter, claims.time)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(financeRouter, claims.finance)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(reportsRouter, claims.reports)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(workStructureRouter, claims.workStructure)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(projectCustomFieldsRouter, claims.projectCustomFields)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(layoutsRouter, claims.layouts)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(customModulesRouter, claims.customModules)
  )
  router.use(
    '/v1/organizations/:organizationId/projects',
    lazyRouter(projectCustomFieldValuesRouter, claims.projectCustomFieldValues)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(templatesRouter, claims.templates)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(automationRouter, claims.automation)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(workflowsRouter, claims.workflows)
  )
  router.use(
    '/v1/organizations/:organizationId/followers',
    lazyRouter(followersRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/reactions',
    lazyRouter(reactionsRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/projects',
    lazyRouter(activityRouter, claims.activity)
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/discussions',
    lazyRouter(discussionsRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/updates',
    lazyRouter(statusUpdatesRouter())
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/resources',
    lazyRouter(resourcePinsRouter())
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/releases',
    lazyRouter(releasesRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/release-units',
    lazyRouter(releaseUnitsRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/deployments',
    lazyRouter(deploymentsRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/deployments',
    lazyRouter(organizationDeploymentsRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/releases',
    lazyRouter(organizationReleasesRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/initiatives/:projectId/updates',
    lazyRouter(statusUpdatesRouter('initiative'))
  )
  router.use(
    '/v1/organizations/:organizationId/initiatives/:projectId/resources',
    lazyRouter(resourcePinsRouter('initiative'))
  )
  router.use(
    '/v1/organizations/:organizationId/initiatives',
    lazyRouter(initiativesRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/initiatives',
    lazyRouter(projectInitiativesRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/views',
    lazyRouter(savedViewsRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/software-entities',
    lazyRouter(softwareRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId',
    lazyRouter(knowledgeRouter, claims.knowledge)
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/behaviour-changes',
    lazyRouter(behaviourRouter)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(dailyReviewRouter, claims.dailyReview)
  )
  router.use(
    '/v1/organizations/:organizationId',
    lazyRouter(glossaryRouter, claims.glossary)
  )
  router.use(
    '/v1/organizations/:organizationId/docs',
    lazyRouter(organizationDocsRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/docs',
    lazyRouter(docsRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/plan-artifacts',
    lazyRouter(planArtifactsRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/client-grants',
    lazyRouter(clientGrantsRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/projects/:projectId/attachment-links',
    lazyRouter(attachmentLinksRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/record-attachments',
    lazyRouter(recordAttachmentsRouter)
  )
  router.use(
    '/portal/organizations/:organizationId/projects/:projectId',
    lazyRouter(portalRouter())
  )
  const portalAuthorUserId = process.env.PROJECTS_PORTAL_AUTHOR_USER_ID?.trim()
  if (portalAuthorUserId) {
    router.use(
      '/portal/organizations/:organizationId/x/client-portal/projects/:projectId',
      lazyRouter(portalRouter(portalAuthorUserId))
    )
  }
  router.use('/public/changelog', lazyRouter(publicChangelogRouter))
  router.use(
    '/internal',
    lazyRouter(issueRetentionInternalRouter, claims.issueRetentionInternal)
  )
  router.use(
    '/internal',
    lazyRouter(issueAutoCloseInternalRouter, claims.issueAutoCloseInternal)
  )
  router.use(
    '/internal',
    lazyRouter(automationInternalRouter, claims.automationInternal)
  )
  router.use(
    '/internal',
    lazyRouter(teamCycleSchedulerRouter, claims.teamCycleScheduler)
  )
  router.use(
    '/internal',
    lazyRouter(teamTriageSchedulerRouter, claims.teamTriageScheduler)
  )
  router.use(
    '/v1/organizations/:organizationId/status-update-feed',
    lazyRouter(statusUpdateFeedRouter)
  )
  router.use(
    '/internal',
    lazyRouter(coordinationInternalRouter, claims.coordinationInternal)
  )
  router.use('/internal', lazyRouter(teamsInternalRouter, claims.teamsInternal))
  router.use(
    '/internal',
    lazyRouter(docsTeamspacesInternalRouter, claims.docsTeamspacesInternal)
  )
  router.use(
    '/internal',
    lazyRouter(deliveryRecoveryInternalRouter, claims.deliveryRecoveryInternal)
  )
  router.use(
    '/internal',
    lazyRouter(integrationInternalRouter, claims.integrationInternal)
  )
  router.use(
    '/internal',
    lazyRouter(webhooksInternalRouter, claims.webhooksInternal)
  )
  router.use(
    '/internal',
    lazyRouter(metricsInternalRouter, claims.metricsInternal)
  )
  router.use(
    '/internal',
    lazyRouter(agentCaptureInternalRouter, claims.agentCaptureInternal)
  )
  router.use(
    '/internal',
    lazyRouter(softwareInternalRouter, claims.softwareInternal)
  )
  router.use(
    '/internal',
    lazyRouter(dailyReviewInternalRouter, claims.dailyReviewInternal)
  )
  router.use(
    '/internal',
    lazyRouter(aiCatalogInternalRouter, claims.aiCatalogInternal)
  )
  router.use('/v1/integration', lazyRouter(integrationRouter))
  router.use(lazyRouter(linearCompatRouter, claims.linearCompat))
  router.use(
    '/v1/organizations/:organizationId/import-jobs',
    lazyRouter(importsRouter)
  )
  router.use(
    '/v1/organizations/:organizationId/exports',
    lazyRouter(exportsRouter)
  )
  const customersHelpers = {
    requireInternalKey,
    requireModules,
    authorizeProjectsScope,
    createRouter: () => Router({ mergeParams: true }),
  }
  router.use(
    '/v1/organizations/:organizationId/x/customers',
    requireInternalKey,
    lazyRouter(customersRouter(customersHelpers))
  )
  router.use(
    '/portal/organizations/:organizationId/x/customers',
    lazyRouter(customersPortalApiRouter(customersHelpers))
  )
  router.use(
    '/v1/organizations/:organizationId/x/delivery-library',
    requireInternalKey,
    lazyRouter(deliveryLibraryRouter(customersHelpers))
  )
  // Named build-time slots; the Community manifest is empty, so nothing is mounted.
  mountApiExtensions(router)

  return router
}
