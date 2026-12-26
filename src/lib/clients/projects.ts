import 'server-only'
import { projectsApiUrl } from '@/lib/configuration'

import { getServiceCredential } from './credential.js'
import { getProjectsApiContext } from '@/lib/auth/api-context'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { getAuthSession, isSignedSession } from '@/lib/auth/session'
import { createActorAttestedFetch } from './actor-attested-fetch.js'

import {
  createProjectsServiceClient,
  type ProjectsServiceClient,
} from '@876/projects/service'
import {
  createProjectsOperatorClient,
  type ProjectsOperatorClient,
} from '@876/projects/operator'

let serviceClient: ProjectsServiceClient | undefined
let operatorClient: ProjectsOperatorClient | undefined

export const fetchAsVerifiedProjectsActor = createActorAttestedFetch(
  async () => {
    const context = await getProjectsApiContext()
    if (!context) return null
    return resolveTeamActorMembershipId(context.orgId, context.userId)
  },
  undefined,
  async () => {
    const session = await getAuthSession()
    return isSignedSession(session) ? (session.accessToken ?? null) : null
  }
)

function getClientOptions() {
  return {
    baseUrl: projectsApiUrl(),
    credential: getServiceCredential(),
    fetch: fetchAsVerifiedProjectsActor,
  }
}

function getServiceClient() {
  if (serviceClient) return serviceClient
  serviceClient = createProjectsServiceClient(getClientOptions())
  return serviceClient
}

function getOperatorClient() {
  if (operatorClient) return operatorClient
  operatorClient = createProjectsOperatorClient(getClientOptions())
  return operatorClient
}

/**
 * The app's server-only Projects client.
 *
 * This is the `service` tier — a first-party 876 app calling the service that
 * owns the domain — not `session`: `src/server` exposes only
 * service credential routes today, so the app resolves the organization from the
 * signed-in session itself and scopes every call by it. The same shape as
 * `apps/crm/src/lib/clients/crm.ts`.
 *
 * Initialization is deferred to first use because the build imports route
 * modules before runtime secrets exist.
 */
export const projects = {
  get agreements() {
    return getServiceClient().agreements
  },
  get approvals() {
    return getServiceClient().approvals
  },
  get scopeBaselines() {
    return getServiceClient().scopeBaselines
  },
  get changeOrders() {
    return getServiceClient().changeOrders
  },
  get changelog() {
    return getServiceClient().changelog
  },
  get clientRequests() {
    return getServiceClient().clientRequests
  },
  get contactAccess() {
    return getServiceClient().contactAccess
  },
  get contactPortal() {
    return getServiceClient().contactPortal
  },
  get customers() {
    return getServiceClient().customers
  },
  get deliverables() {
    return getServiceClient().deliverables
  },
  get deliveryLibrary() {
    return getServiceClient().deliveryLibrary
  },
  get documentRegister() {
    return getServiceClient().documentRegister
  },
  get engagements() {
    return getServiceClient().engagements
  },
  get handover() {
    return getServiceClient().handover
  },
  get renewals() {
    return getServiceClient().renewals
  },
  get agentSessions() {
    return getServiceClient().agentSessions
  },
  get live() {
    return getServiceClient().live
  },
  get issueIntake() {
    return getServiceClient().issueIntake
  },
  get workspaceAnnouncements() {
    return getServiceClient().workspaceAnnouncements
  },
  get modules() {
    return getServiceClient().modules
  },
  get tenants() {
    return getServiceClient().tenants
  },
  get projects() {
    return getServiceClient().projects
  },
  get suggestions() {
    return getServiceClient().suggestions
  },
  get teams() {
    return getServiceClient().teams
  },
  get teamCycles() {
    return getServiceClient().teamCycles
  },
  get teamTriage() {
    return getServiceClient().teamTriage
  },
  get docsTeamspaces() {
    return getServiceClient().docsTeamspaces
  },
  get projectCollaborators() {
    return getServiceClient().projectCollaborators
  },
  get statusUpdates() {
    return getServiceClient().statusUpdates
  },
  get resourcePins() {
    return getServiceClient().resourcePins
  },
  get listViews() {
    return getServiceClient().listViews
  },
  get savedViews() {
    return getServiceClient().savedViews
  },
  get projectTeams() {
    return getServiceClient().projectTeams
  },
  get software() {
    return getServiceClient().software
  },
  get knowledge() {
    return getServiceClient().knowledge
  },
  get dashboardLayouts() {
    return getServiceClient().dashboardLayouts
  },
  get homeDashboard() {
    return getServiceClient().homeDashboard
  },
  get metrics() {
    return getServiceClient().metrics
  },
  get projectTemplates() {
    return getServiceClient().projectTemplates
  },
  get issueTemplates() {
    return getServiceClient().issueTemplates
  },
  get issues() {
    return getServiceClient().issues
  },
  get delivery() {
    return getServiceClient().delivery
  },
  get preferences() {
    return getServiceClient().preferences
  },
  get appFrame() {
    return getServiceClient().appFrame
  },
  get reviews() {
    return getServiceClient().reviews
  },
  get runtime() {
    return getServiceClient().runtime
  },
  get externalWorkItems() {
    return getServiceClient().externalWorkItems
  },
  get code() {
    return getServiceClient().code
  },
  get developmentLinks() {
    return getServiceClient().developmentLinks
  },
  get issueRelations() {
    return getServiceClient().issueRelations
  },
  get issueDependencies() {
    return getServiceClient().issueDependencies
  },
  get labels() {
    return getServiceClient().labels
  },
  get initiatives() {
    return getServiceClient().initiatives
  },
  get captures() {
    return getServiceClient().captures
  },
  get comments() {
    return getServiceClient().comments
  },
  get workItemTypes() {
    return getServiceClient().workItemTypes
  },
  get workflowStates() {
    return getServiceClient().workflowStates
  },
  get workflows() {
    return getServiceClient().workflows
  },
  get automationRules() {
    return getServiceClient().automationRules
  },
  get notifications() {
    return getServiceClient().notifications
  },
  get reactions() {
    return getServiceClient().reactions
  },
  get followers() {
    return getServiceClient().followers
  },
  get activity() {
    return getServiceClient().activity
  },
  get discussions() {
    return getServiceClient().discussions
  },
  get plans() {
    return getServiceClient().plans
  },
  get docs() {
    return getServiceClient().docs
  },
  get planArtifacts() {
    return getServiceClient().planArtifacts
  },
  get clientGrants() {
    return getServiceClient().clientGrants
  },
  get goals() {
    return getServiceClient().goals
  },
  get cycles() {
    return getServiceClient().cycles
  },
  get releases() {
    return getServiceClient().releases
  },
  get releaseUnits() {
    return getServiceClient().releaseUnits
  },
  get changeEntries() {
    return getServiceClient().changeEntries
  },
  get deployments() {
    return getServiceClient().deployments
  },
  get events() {
    return getServiceClient().events
  },
  get reminders() {
    return getServiceClient().reminders
  },
  get calendar() {
    return getServiceClient().calendar
  },
  get myWork() {
    return getServiceClient().myWork
  },
  get taskLists() {
    return getServiceClient().taskLists
  },
  get gantt() {
    return getServiceClient().gantt
  },
  get baselines() {
    return getServiceClient().baselines
  },
  get timeEntries() {
    return getServiceClient().timeEntries
  },
  get timesheets() {
    return getServiceClient().timesheets
  },
  get projectBilling() {
    return getServiceClient().projectBilling
  },
  get budgets() {
    return getServiceClient().budgets
  },
  get rates() {
    return getServiceClient().rates
  },
  get customFields() {
    return getServiceClient().customFields
  },
  get customModules() {
    return getServiceClient().customModules
  },
  get projectCustomFields() {
    return getServiceClient().projectCustomFields
  },
  get layouts() {
    return getServiceClient().layouts
  },
  get customFieldValues() {
    return getServiceClient().customFieldValues
  },
  get presets() {
    return getServiceClient().presets
  },
  get reports() {
    return getServiceClient().reports
  },
  get capacity() {
    return getServiceClient().capacity
  },
  get guidance() {
    return getServiceClient().guidance
  },
  get aiCatalogAdmin() {
    return getOperatorClient().aiCatalogAdmin
  },
  get guidanceAdmin() {
    return getOperatorClient().guidanceAdmin
  },
}
