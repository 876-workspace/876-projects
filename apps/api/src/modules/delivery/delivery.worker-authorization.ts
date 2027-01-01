import {
  defaultCapabilities,
  isPathWithinBriefScope,
  ROLE_CAPABILITIES,
  type AgentCapability,
} from '@876/projects/agent-authority'
import {
  delegationTokenOwnedByParent,
  verifyDelegationToken,
} from './delivery.delegation-service.js'
import {
  hasBriefAttemptByOtherExecution,
  hasBriefAttemptInRun,
  hasLiveProcess,
  retrieveExecution,
  retrieveExecutionPlace,
  retrieveCheck,
} from './delivery.execution-service.js'
import { retrieveSession } from '../harness-sessions/index.js'
import { listRunTasks } from '../run-tasks/index.js'
import { retrieve as retrieveIssue } from '../issues/index.js'
import { retrieve as retrieveProject } from '../projects/index.js'
import { evaluateLauncherProjectCeiling } from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import {
  findTermProjectId,
  isKnowledgeRebindInProject,
  isKnowledgeSourceInProject,
  isKnowledgeSyncInProject,
  isKnowledgeUpsertInProject,
  isRepositoryInProject,
} from '../glossary/index.js'
import {
  phaseIsInProject,
  retrieveBrief,
  retrieveStep,
} from './delivery.plan-service.js'
import {
  listReportsByExecution,
  retrieveExecutionReport,
} from './delivery.report-service.js'
import { retrieveAccessRequest } from './delivery.access-service.js'
import { retrieveDaemonCommand } from './delivery.commands-service.js'
import {
  normalizeRepositoryPath,
  type DelegationTokenClaims,
} from '@876/projects/contracts'

type WorkerRequest = {
  organizationId: string
  token: string
  method: string
  route: string
  params: Record<string, unknown>
  query?: Record<string, unknown>
  body: Record<string, unknown>
  onAuthorized?: (executionId: string, claims: DelegationTokenClaims) => void
  onDenied?: (claims: DelegationTokenClaims) => void
}

type ProjectReach = (
  projectRef: string,
  access: 'read' | 'write'
) => Promise<boolean>

async function canReadIssue(
  organizationId: string,
  grant: DelegationTokenClaims,
  issueRef: string,
  reach: ProjectReach
): Promise<boolean> {
  const target = await retrieveIssue(organizationId, issueRef)
  if (target.error) return false
  // An Issue with no Project is outside every Project reach.
  return (
    target.data.projectId === grant.projectId ||
    (target.data.projectId !== null &&
      (await reach(target.data.projectId, 'read')))
  )
}

async function canWriteIssue(
  organizationId: string,
  grant: DelegationTokenClaims,
  issueRef: string,
  reach: ProjectReach
): Promise<boolean> {
  const issue = await retrieveIssue(organizationId, issueRef)
  if (issue.error) return false
  if (issue.data.projectId !== grant.projectId) {
    // A credential holding a capability beyond its role set reaches every
    // project its launcher can reach; plain workers stay in the Run project.
    return issue.data.projectId !== null
      ? reach(issue.data.projectId, 'write')
      : false
  }
  // An orchestrator's rights cover its project; a worker's, its own Issues.
  if (grant.scopeRole === 'orchestrator') return true
  if (grant.issueIds.includes(issue.data.id)) return true
  return reach(issue.data.projectId, 'write')
}

function resolveDelegatedScope(
  organizationId: string,
  grant: DelegationTokenClaims,
  reach: ProjectReach
) {
  return {
    canReadIssue: (issueRef: string) =>
      canReadIssue(organizationId, grant, issueRef, reach),
    canWriteIssue: (issueRef: string) =>
      canWriteIssue(organizationId, grant, issueRef, reach),
    orchestrator: grant.scopeRole === 'orchestrator',
  }
}

async function matchesGrantedProject(
  organizationId: string,
  grant: DelegationTokenClaims,
  projectRef: unknown,
  reach: ProjectReach,
  access: 'read' | 'write' = 'read'
): Promise<boolean> {
  if (typeof projectRef !== 'string' || !projectRef) return false
  if (projectRef === grant.projectId) return true
  const project = await retrieveProject(organizationId, projectRef)
  if (project.error) return false
  return project.data.id === grant.projectId || reach(project.data.id, access)
}

/** Exact route allowlist. Operator routes remain denied even when MCP policy is bypassed. */
export async function authorizeWorkerRequest(
  input: WorkerRequest
): Promise<boolean> {
  const verified = await verifyDelegationToken(
    input.organizationId,
    input.token
  )
  if (verified.error) return false
  const permitted = await authorizeGrantedWorkerRequest(input, verified.data)
  if (permitted) input.onAuthorized?.(verified.data.executionId, verified.data)
  else input.onDenied?.(verified.data)
  return permitted
}

async function authorizeGrantedWorkerRequest(
  input: WorkerRequest,
  grant: DelegationTokenClaims
): Promise<boolean> {
  if (
    input.body.createdByUserId != null ||
    (input.body.createdByExecutionId != null &&
      input.body.createdByExecutionId !== grant.executionId)
  )
    return false
  // Live launcher ceiling: agents inherit the authority of the person or Run
  // that launched them, never more. If the launching person loses project
  // access or is demoted to viewer, live worker credentials immediately lose
  // the corresponding read/write access on the project.
  if (grant.launchedByUserId) {
    const tenant = await tenants.resolveTenant(input.organizationId)
    if (!tenant) return false
    const access =
      input.method === 'GET' || input.method === 'HEAD' ? 'read' : 'write'
    const ceiling = await evaluateLauncherProjectCeiling(
      input.organizationId,
      tenant.id,
      grant.projectId,
      { userId: grant.launchedByUserId },
      access
    )
    if (!ceiling.allowed) return false
  }
  const orchestrator = grant.scopeRole === 'orchestrator'
  const roleCapabilities: readonly string[] = defaultCapabilities(
    orchestrator ? 'orchestrator' : 'worker',
    grant.executionRole
  )
  const capabilities = new Set(grant.capabilities ?? roleCapabilities)
  // A credential holding a capability beyond its role set reaches every
  // project its launcher can reach, capped by the launcher's live authority.
  // Plain workers keep the Run project.
  const beyondRole = [...capabilities].some(
    (capability) => !roleCapabilities.includes(capability)
  )
  const crossProject = beyondRole && Boolean(grant.launchedByUserId)
  const reachCache = new Map<string, Promise<boolean>>()
  const launcherReach: ProjectReach = (projectRef, access) => {
    const key = `${access}:${projectRef}`
    let cached = reachCache.get(key)
    if (!cached) {
      cached = (async () => {
        const project = await retrieveProject(input.organizationId, projectRef)
        if (project.error) return false
        const tenant = await tenants.resolveTenant(input.organizationId)
        if (!tenant || !grant.launchedByUserId) return false
        const ceiling = await evaluateLauncherProjectCeiling(
          input.organizationId,
          tenant.id,
          project.data.id,
          { userId: grant.launchedByUserId },
          access
        )
        return ceiling.allowed
      })()
      reachCache.set(key, cached)
    }
    return cached
  }
  const reach: ProjectReach = (projectRef, access) =>
    crossProject ? launcherReach(projectRef, access) : Promise.resolve(false)
  // Phase 13: published references are read across projects. A worker with
  // documentation.read reads another project's references only where its
  // launching person can read that project; it never writes there.
  const referenceReach: ProjectReach = (projectRef, access) =>
    access === 'read' && grant.launchedByUserId
      ? launcherReach(projectRef, access)
      : reach(projectRef, access)
  const scope = resolveDelegatedScope(input.organizationId, grant, reach)
  const projectAccess =
    input.method === 'GET' || input.method === 'HEAD' ? 'read' : 'write'
  const allowed = (capability: AgentCapability) => capabilities.has(capability)
  const allowedIssueWrite = async (
    issueRef: string,
    capability: AgentCapability
  ) => {
    if (allowed(capability) && (await scope.canWriteIssue(issueRef)))
      return true
    const issue = await retrieveIssue(input.organizationId, issueRef)
    return (
      !issue.error &&
      issue.data.projectId === grant.projectId &&
      (grant.extraIssueGrants ?? []).some(
        (entry) =>
          entry.issueId === issue.data.id && entry.capability === capability
      )
    )
  }
  const allowedIssueRead = async (issueRef: string) => {
    const issue = await retrieveIssue(input.organizationId, issueRef)
    if (issue.error) return false
    if (issue.data.projectId !== grant.projectId)
      return (
        allowed('issue.read') &&
        issue.data.projectId !== null &&
        (await reach(issue.data.projectId, 'read'))
      )
    return (
      allowed('issue.read') ||
      grant.readIssueIds?.includes(issue.data.id) === true
    )
  }
  /**
   * Whether the rights a request gives to an Execution stay within the
   * caller's own. Without a list of its own, it gets those of its role that
   * the caller holds.
   */
  const mayGrantRights = async (
    child: { role: string | null; assignedIssueId?: string | null },
    body: Record<string, unknown>,
    additionalKey: 'additionalCapabilities' | 'grants'
  ): Promise<boolean> => {
    if (
      (child.role === 'orchestrator' && !orchestrator) ||
      typeof child.assignedIssueId !== 'string' ||
      !(await scope.canWriteIssue(child.assignedIssueId))
    )
      return false
    const held = (capabilities: unknown) =>
      Array.isArray(capabilities) &&
      capabilities.every((capability) => allowed(capability as AgentCapability))
    const additional = body[additionalKey]
    if (additional !== undefined && !held(additional)) return false
    if (body.capabilities != null) return held(body.capabilities)
    body.capabilities =
      ROLE_CAPABILITIES[
        child.role === 'orchestrator' ? 'orchestrator' : 'worker'
      ].filter(allowed)
    return true
  }
  const route = `${input.method} ${input.route}`
  if (
    [
      'POST /delivery/operation-locks/acquire',
      'POST /delivery/operation-locks/renew',
      'POST /delivery/operation-locks/release',
    ].includes(route)
  )
    return (
      allowed('execution.self.write') &&
      input.body.holderExecutionId === grant.executionId
    )
  if (route === 'POST /delivery/daemon/commands') {
    if (input.body.requestedByExecutionId !== grant.executionId) return false
    if (input.body.kind === 'heavy_job') return allowed('execution.self.write')
    if (
      input.body.kind !== 'delegate_start' ||
      !allowed('execution.delegate') ||
      typeof input.body.executionId !== 'string'
    )
      return false
    const [child, place] = await Promise.all([
      retrieveExecution(input.organizationId, input.body.executionId),
      retrieveExecutionPlace(input.organizationId, input.body.executionId),
    ])
    return (
      !child.error &&
      child.data.status === 'queued' &&
      (place?.parentExecutionId === grant.executionId ||
        place?.launchedByExecutionId === grant.executionId) &&
      mayGrantRights(child.data, input.body, 'grants')
    )
  }
  if (route === 'GET /delivery/daemon/commands/:commandId') {
    if (
      !(allowed('execution.self.read') || allowed('run.read')) ||
      typeof input.params.commandId !== 'string'
    )
      return false
    const command = await retrieveDaemonCommand(
      input.organizationId,
      input.params.commandId
    )
    return (
      !command.error &&
      command.data.requestedByExecutionId === grant.executionId
    )
  }
  if (route === 'POST /delivery/executions/:executionId/access-requests')
    return (
      typeof grant.tokenId === 'string' &&
      input.params.executionId === grant.executionId
    )
  if (
    [
      'GET /delivery/access-requests/:requestId',
      'POST /delivery/access-requests/:requestId/decision',
    ].includes(route)
  ) {
    if (typeof input.params.requestId !== 'string') return false
    const request = await retrieveAccessRequest(
      input.organizationId,
      input.params.requestId
    )
    if (request.error) return false
    if (input.method === 'GET')
      return (
        request.data.executionId === grant.executionId ||
        request.data.parentExecutionId === grant.executionId
      )
    if (
      !allowed('execution.delegate') ||
      request.data.parentExecutionId !== grant.executionId ||
      input.body.parentExecutionId !== grant.executionId
    )
      return false
    if (input.body.approve === false) return true
    const cap = request.data.capability as AgentCapability
    if (!allowed(cap)) return false
    if (request.data.access === 'read')
      return scope.canReadIssue(request.data.issueId)
    if (request.data.access === 'capability')
      return scope.canReadIssue(request.data.issueId)
    return (
      allowed('issue.read') &&
      (await scope.canReadIssue(request.data.issueId)) &&
      scope.canWriteIssue(request.data.issueId)
    )
  }
  if (route === 'GET /delivery/agent-sessions/:sessionId') {
    if (
      !allowed('execution.self.read') ||
      typeof input.params.sessionId !== 'string'
    )
      return false
    if (input.params.sessionId === grant.executionId) return true
    const target = await retrieveExecutionPlace(
      input.organizationId,
      input.params.sessionId
    )
    return target?.runId === grant.runId
  }
  if (
    route === 'POST /delivery/agent-sessions/:sessionId/update' ||
    route === 'POST /delivery/agent-sessions/:sessionId/end'
  ) {
    if (
      !allowed('execution.self.write') ||
      typeof input.params.sessionId !== 'string'
    )
      return false
    if (input.params.sessionId === grant.executionId) return true
    // A parent may update or end its own direct child once no process of the
    // child is running: in-process sub-agents (Claude's Agent tool) have no
    // process of their own, so their parent's hook ends them (PROJ-218).
    const child = await retrieveExecutionPlace(
      input.organizationId,
      input.params.sessionId
    )
    return (
      child?.runId === grant.runId &&
      child.parentExecutionId === grant.executionId &&
      !(await hasLiveProcess(input.organizationId, input.params.sessionId))
    )
  }
  if (route === 'POST /delivery/delegation-tokens/verify')
    return input.body.token === input.token
  if (
    orchestrator &&
    route === 'POST /delivery/delegation-tokens/:tokenId/refresh'
  )
    return (
      allowed('execution.delegate') &&
      input.body.parentExecutionId === grant.executionId &&
      typeof input.params.tokenId === 'string'
    )
  if (
    orchestrator &&
    route === 'POST /delivery/delegation-tokens/:tokenId/revoke'
  )
    return (
      allowed('execution.delegate') &&
      typeof input.params.tokenId === 'string' &&
      delegationTokenOwnedByParent(
        input.organizationId,
        input.params.tokenId,
        grant.executionId,
        grant.runId
      )
    )
  if (orchestrator && route === 'POST /delivery/runs/:runId/executions')
    return (
      allowed('execution.delegate') &&
      input.params.runId === grant.runId &&
      input.body.parentExecutionId === grant.executionId &&
      typeof input.body.issueId === 'string' &&
      scope.canWriteIssue(input.body.issueId)
    )
  if (route === 'POST /delivery/delegations')
    return (
      allowed('execution.delegate') &&
      input.body?.parentExecutionId === grant.executionId
    )
  if (route === 'POST /delivery/executions/:executionId/launch-recipes')
    return (
      allowed('execution.delegate') &&
      input.params.executionId === grant.executionId
    )
  if (route === 'GET /delivery/executions/:executionId/delegations')
    return (
      (orchestrator ||
        allowed('execution.self.read') ||
        allowed('execution.delegate')) &&
      input.params?.executionId === grant.executionId
    )
  if (route === 'GET /delivery/executions/:executionId/notices')
    return (
      (orchestrator ||
        allowed('execution.self.read') ||
        allowed('execution.delegate')) &&
      input.params?.executionId === grant.executionId
    )
  if (route === 'POST /delivery/executions/:executionId/notices/seen')
    return (
      (orchestrator ||
        allowed('execution.self.write') ||
        allowed('execution.self.read') ||
        allowed('execution.delegate')) &&
      input.params?.executionId === grant.executionId
    )
  if (route === 'GET /delivery/fleet')
    return (
      allowed('projects.read') ||
      allowed('run.read') ||
      allowed('execution.self.read') ||
      allowed('execution.delegate')
    )
  if (route === 'POST /delivery/route-health')
    return (
      (orchestrator ||
        allowed('execution.delegate') ||
        allowed('execution.self.write')) &&
      (input.body?.observedByExecutionId === undefined ||
        input.body?.observedByExecutionId === grant.executionId)
    )
  if (orchestrator && route === 'POST /delivery/runs/:runId/briefs')
    return (
      allowed('execution.delegate') &&
      input.params.runId === grant.runId &&
      input.body.executionId === grant.executionId
    )
  if (orchestrator && route === 'POST /delivery/phases/:phaseId/briefs') {
    if (
      !allowed('execution.delegate') ||
      typeof input.params.phaseId !== 'string' ||
      (input.body.executionId != null &&
        input.body.executionId !== grant.executionId)
    )
      return false
    return phaseIsInProject(
      input.organizationId,
      input.params.phaseId,
      grant.projectId
    )
  }
  if (
    orchestrator &&
    route ===
      'POST /projects/:projectId/plans/:planId/phases/:phaseId/notes/:noteId/resolve'
  ) {
    return (
      (allowed('documentation.manage') || allowed('execution.delegate')) &&
      (await matchesGrantedProject(
        input.organizationId,
        grant,
        input.params.projectId,
        reach,
        projectAccess
      ))
    )
  }
  if (route === 'POST /delivery/executions/:executionId/delegation-tokens') {
    if (
      !allowed('execution.delegate') ||
      typeof input.params.executionId !== 'string' ||
      input.body.createdByExecutionId !== grant.executionId
    )
      return false
    if (input.body.briefId != null) {
      if (typeof input.body.briefId !== 'string' || !input.body.briefId.trim())
        return false
      const targetBrief = await retrieveBrief(
        input.organizationId,
        input.body.briefId
      )
      if (targetBrief.error) return false
      const briefAllowed =
        targetBrief.data.runId === grant.runId ||
        (targetBrief.data.phaseId !== null &&
          (await phaseIsInProject(
            input.organizationId,
            targetBrief.data.phaseId,
            grant.projectId
          )))
      if (!briefAllowed) return false
    }
    if (input.body.phaseId != null) {
      if (typeof input.body.phaseId !== 'string' || !input.body.phaseId.trim())
        return false
      if (
        !(await phaseIsInProject(
          input.organizationId,
          input.body.phaseId,
          grant.projectId
        ))
      )
        return false
    }
    const child = await retrieveExecution(
      input.organizationId,
      input.params.executionId
    )
    return (
      !child.error &&
      child.data.parentExecutionId === grant.executionId &&
      mayGrantRights(child.data, input.body, 'additionalCapabilities')
    )
  }
  if (
    route === 'POST /delivery/executions/:executionId/runtime-update' &&
    input.params.executionId === grant.executionId
  ) {
    if (!allowed('execution.self.write')) return false
    const allowedSelfKeys = new Set([
      'runtimeStatus',
      'heartbeat',
      'pid',
      'machineId',
      'threadRef',
      'runRef',
      'harness',
      'provider',
    ])
    if (Object.keys(input.body).some((key) => !allowedSelfKeys.has(key)))
      return false
    if (
      input.body.runtimeStatus !== undefined &&
      input.body.runtimeStatus !== 'connected' &&
      input.body.runtimeStatus !== 'running'
    )
      return false
    if (input.body.heartbeat !== undefined && input.body.heartbeat !== true)
      return false
    return (
      input.body.runtimeStatus !== undefined ||
      input.body.heartbeat === true ||
      input.body.threadRef !== undefined ||
      input.body.runRef !== undefined
    )
  }
  if (
    orchestrator &&
    [
      'POST /delivery/executions/:executionId/runtime-binding',
      'POST /delivery/executions/:executionId/runtime-update',
    ].includes(route)
  ) {
    if (
      !allowed('execution.delegate') ||
      typeof input.params.executionId !== 'string' ||
      input.body.parentExecutionId !== grant.executionId
    )
      return false
    const child = await retrieveExecution(
      input.organizationId,
      input.params.executionId
    )
    return (
      !child.error &&
      child.data.runId === grant.runId &&
      child.data.parentExecutionId === grant.executionId &&
      typeof child.data.assignedIssueId === 'string' &&
      scope.canWriteIssue(child.data.assignedIssueId)
    )
  }
  if (route === 'GET /guidance/:slug') return allowed('projects.read')
  if (route === 'POST /guidance/:guidanceId/proposals')
    return allowed('guidance.propose')
  if (route === 'GET /agent-configuration') return allowed('projects.read')
  if (orchestrator && route === 'GET /agent-routing')
    return allowed('projects.read') && allowed('execution.delegate')
  if (route === 'POST /guidance/cards/deliver')
    return (
      allowed('projects.read') &&
      input.body.sessionId === grant.executionId &&
      input.body.channel !== 'canary'
    )
  if (route === 'POST /guidance/resolve')
    return (
      allowed('projects.read') &&
      input.body.executionId === grant.executionId &&
      (input.body.runId === undefined || input.body.runId === grant.runId) &&
      input.body.channel !== 'canary'
    )
  if (
    [
      'GET /delivery/runs/:runId',
      'GET /delivery/runs/:runId/context',
      'GET /delivery/runs/:runId/plan',
      'GET /delivery/runs/:runId/tasks',
      'GET /delivery/runs/:runId/steps',
      'GET /delivery/runs/:runId/verifications',
      'GET /delivery/runs/:runId/reconciliation-obligations',
    ].includes(route)
  )
    return allowed('run.read') && input.params.runId === grant.runId
  if (
    [
      'GET /delivery/runs/:runId/plan/history',
      'GET /delivery/runs/:runId/briefs',
      'GET /delivery/runs/:runId/executions',
      'GET /delivery/runs/:runId/reports',
    ].includes(route)
  )
    return allowed('run.read') && input.params.runId === grant.runId
  if (
    route === 'GET /delivery/executions/:executionId' ||
    route === 'GET /delivery/executions/:executionId/reports'
  ) {
    if (
      !allowed('execution.self.read') ||
      typeof input.params.executionId !== 'string'
    )
      return false
    if (input.params.executionId === grant.executionId) return true
    const target = await retrieveExecution(
      input.organizationId,
      input.params.executionId
    )
    return !target.error && target.data.runId === grant.runId
  }
  // The route's project scope cuts this list to the grant's own project.
  if (route === 'GET /delivery/runs') return orchestrator && allowed('run.read')
  if (route === 'GET /delivery/reports')
    return allowed('run.read') && input.query?.runId === grant.runId
  if (route === 'GET /delivery/reports/:reportId') {
    if (!allowed('run.read') || typeof input.params.reportId !== 'string')
      return false
    const report = await retrieveExecutionReport(
      input.organizationId,
      input.params.reportId
    )
    if (report.error) return false
    const execution = await retrieveExecution(
      input.organizationId,
      report.data.executionId
    )
    return !execution.error && execution.data.runId === grant.runId
  }
  if (route === 'PATCH /delivery/executions/:executionId') {
    if (
      orchestrator &&
      allowed('execution.delegate') &&
      typeof input.params.executionId === 'string' &&
      input.params.executionId !== grant.executionId
    ) {
      if (
        Object.keys(input.body).some(
          (key) =>
            !['status', 'exitCode', 'terminationReason', 'finishedAt'].includes(
              key
            )
        )
      )
        return false
      const child = await retrieveExecution(
        input.organizationId,
        input.params.executionId
      )
      if (
        child.error ||
        child.data.runId !== grant.runId ||
        child.data.parentExecutionId !== grant.executionId ||
        typeof child.data.assignedIssueId !== 'string' ||
        !(await scope.canWriteIssue(child.data.assignedIssueId))
      )
        return false
      if (input.body.status === 'completed') {
        const reports = await listReportsByExecution(
          input.organizationId,
          input.params.executionId,
          { limit: 1 }
        )
        if (
          reports.error ||
          reports.data.items[0]?.status !== 'final' ||
          reports.data.items[0]?.result !== 'completed'
        )
          return false
      }
      return true
    }
    if (
      !allowed('execution.self.write') ||
      input.params.executionId !== grant.executionId
    )
      return false
    if (typeof input.body.harnessSessionId === 'string') {
      const session = await retrieveSession(
        input.organizationId,
        input.body.harnessSessionId
      )
      if (
        session.error ||
        session.data.sourceRef !== `delegated:${grant.executionId}`
      )
        return false
    }
    return true
  }
  if (
    route === 'POST /delivery/executions/:executionId/reports' ||
    route === 'POST /delivery/executions/:executionId/report'
  ) {
    if (
      allowed('delivery.self.create') &&
      input.params.executionId === grant.executionId
    )
      return true
    if (
      orchestrator &&
      route === 'POST /delivery/executions/:executionId/reports' &&
      input.body.kind === 'recovery' &&
      typeof input.params.executionId === 'string'
    ) {
      const child = await retrieveExecution(
        input.organizationId,
        input.params.executionId
      )
      return (
        !child.error &&
        child.data.runId === grant.runId &&
        child.data.parentExecutionId === grant.executionId
      )
    }
    return false
  }
  if (
    route === 'GET /delivery/briefs/:briefId/context' ||
    route === 'GET /delivery/briefs/:briefId' ||
    route === 'GET /delivery/briefs/:briefId/revisions' ||
    route === 'GET /delivery/briefs/:briefId/executions' ||
    route === 'GET /delivery/briefs/:briefId/notes' ||
    route === 'POST /delivery/briefs/:briefId/attempts' ||
    route === 'POST /delivery/briefs/:briefId/notes' ||
    route === 'POST /delivery/briefs/:briefId/notes/:noteId/resolve'
  ) {
    if (typeof input.params.briefId !== 'string') return false
    if (route === 'POST /delivery/briefs/:briefId/notes/:noteId/resolve') {
      if (
        !orchestrator ||
        !(allowed('documentation.manage') || allowed('execution.delegate'))
      )
        return false
    } else {
      const requiredCap =
        route === 'POST /delivery/briefs/:briefId/notes'
          ? 'delivery.self.create'
          : 'run.read'
      if (!allowed(requiredCap)) return false
    }
    if (route === 'POST /delivery/briefs/:briefId/attempts') {
      if (
        input.body.sessionId !== undefined &&
        input.body.sessionId !== grant.executionId
      )
        return false
      input.body.sessionId ??= grant.executionId
    }
    if (route === 'POST /delivery/briefs/:briefId/notes') {
      if (
        input.body.authorUserId != null ||
        (input.body.authorExecutionId != null &&
          input.body.authorExecutionId !== grant.executionId)
      )
        return false
      input.body.authorExecutionId ??= grant.executionId
    }
    const brief = await retrieveBrief(
      input.organizationId,
      input.params.briefId
    )
    if (brief.error) return false
    if (
      route === 'GET /delivery/briefs/:briefId/context' &&
      input.query?.executionId !== undefined
    ) {
      if (
        typeof input.query.executionId !== 'string' ||
        !input.query.executionId.trim()
      )
        return false
      if (input.query.executionId !== grant.executionId) {
        if (!orchestrator) return false
        const targetExecution = await retrieveExecution(
          input.organizationId,
          input.query.executionId
        )
        if (
          targetExecution.error ||
          targetExecution.data.runId !== grant.runId ||
          (targetExecution.data.briefId !== null &&
            targetExecution.data.briefId !== brief.data.id)
        )
          return false
      }
    }
    // Attempt ownership wins over where the Brief currently sits: a worker
    // running on this Brief keeps access even if the Brief later moves to
    // another Run. A worker bound to a different Brief never reads, notes, or
    // joins this one. Orchestrators keep Run- and project-phase-scoped access.
    const callerExecution = await retrieveExecution(
      input.organizationId,
      grant.executionId
    )
    const callerBriefId = !callerExecution.error
      ? callerExecution.data.briefId
      : null
    if (orchestrator) {
      if (callerBriefId === brief.data.id) return true
      if (brief.data.runId === grant.runId) return true
      if (
        await hasBriefAttemptInRun(
          input.organizationId,
          brief.data.id,
          grant.runId
        )
      )
        return true
      if (
        brief.data.phaseId !== null &&
        (await phaseIsInProject(
          input.organizationId,
          brief.data.phaseId,
          grant.projectId
        ))
      )
        return true
      return false
    }
    if (callerBriefId !== null) {
      return callerBriefId === brief.data.id
    }
    const hasExplicitTarget = grant.briefId != null || grant.phaseId != null
    if (hasExplicitTarget) {
      const matchesTarget =
        grant.briefId != null
          ? grant.briefId === brief.data.id
          : brief.data.phaseId !== null && grant.phaseId === brief.data.phaseId
      if (!matchesTarget) return false
      const inProjectOrRun =
        brief.data.runId === grant.runId ||
        (await hasBriefAttemptInRun(
          input.organizationId,
          brief.data.id,
          grant.runId
        )) ||
        (brief.data.phaseId !== null &&
          (await phaseIsInProject(
            input.organizationId,
            brief.data.phaseId,
            grant.projectId
          )))
      if (!inProjectOrRun) return false
      // Before joining a Brief sitting in another Run, an unattached worker may
      // read it or POST /attempts to join, never inject notes into the old Run.
      if (
        route === 'POST /delivery/briefs/:briefId/notes' &&
        brief.data.runId !== null &&
        brief.data.runId !== grant.runId
      )
        return false
      return true
    }
    // No grant names a Brief: an unattached plain worker reaches only Briefs of
    // its own Run that no other worker has attempted (R3-B1). Another worker's
    // Brief, live or finished, is never reachable without an explicit grant.
    if (brief.data.runId !== grant.runId) return false
    return !(await hasBriefAttemptByOtherExecution(
      input.organizationId,
      brief.data.id,
      grant.executionId
    ))
  }
  if (route === 'GET /delivery/steps/:stepId') {
    if (!allowed('run.read') || typeof input.params.stepId !== 'string')
      return false
    const step = await retrieveStep(input.organizationId, input.params.stepId)
    return !step.error && step.data.runId === grant.runId
  }
  if (
    [
      'GET /delivery/tasks/:taskId',
      'GET /delivery/tasks/:taskId/attempts',
    ].includes(route)
  ) {
    if (!allowed('run.read') || typeof input.params.taskId !== 'string')
      return false
    const tasks = await listRunTasks(input.organizationId, grant.runId)
    return (
      !tasks.error && tasks.data.some((task) => task.id === input.params.taskId)
    )
  }
  if (route === 'POST /delivery/runs/:runId/verifications')
    return (
      allowed('verification.self.create') &&
      input.params.runId === grant.runId &&
      input.body.executionId === grant.executionId
    )
  if (route === 'POST /projects/:projectId/software-entities/reconcile')
    return (
      allowed('run.reconcile.self') &&
      input.params.projectId === grant.projectId &&
      input.body.runId === grant.runId &&
      input.body.executionId === grant.executionId
    )
  if (
    route === 'PATCH /delivery/verifications/:checkId' ||
    route === 'GET /delivery/verifications/:checkId'
  ) {
    if (typeof input.params.checkId !== 'string') return false
    const check = await retrieveCheck(
      input.organizationId,
      input.params.checkId
    )
    return (
      !check.error &&
      check.data.runId === grant.runId &&
      check.data.executionId === grant.executionId &&
      allowed(
        route.startsWith('PATCH') ? 'verification.self.update' : 'run.read'
      )
    )
  }
  if (
    route === 'GET /issues/:issueRef/comments' ||
    route === 'POST /issues/:issueRef/comments'
  ) {
    const capability =
      input.method === 'GET' ? 'issue.read' : 'issue.comment.write'
    if (typeof input.params.issueRef !== 'string') return false
    if (input.method === 'GET') return allowedIssueRead(input.params.issueRef)
    return allowedIssueWrite(input.params.issueRef, capability)
  }
  if (route === 'GET /issues/:issueRef') {
    if (typeof input.params.issueRef !== 'string') return false
    return allowedIssueRead(input.params.issueRef)
  }
  if (route === 'GET /issues')
    return (
      allowed('issue.read') &&
      (input.query?.project === undefined ||
        (await matchesGrantedProject(
          input.organizationId,
          grant,
          input.query.project,
          reach,
          projectAccess
        )))
    )
  if (route === 'GET /goals')
    return (
      allowed('projects.read') &&
      matchesGrantedProject(
        input.organizationId,
        grant,
        input.query?.projectId,
        reach,
        projectAccess
      )
    )
  if (route === 'POST /goals')
    return (
      allowed('goal.manage') &&
      input.body.actorUserId == null &&
      matchesGrantedProject(
        input.organizationId,
        grant,
        input.body.projectId,
        reach,
        'write'
      )
    )
  if (route === 'GET /goals/:id' || route === 'PATCH /goals/:id')
    return input.method === 'GET'
      ? allowed('projects.read')
      : allowed('goal.manage') && input.body.actorUserId == null
  if (
    [
      'GET /projects/:projectId/plans',
      'GET /projects/:projectId/plans/:planId',
    ].includes(route)
  )
    return (
      allowed('documentation.read') &&
      matchesGrantedProject(
        input.organizationId,
        grant,
        input.params.projectId,
        reach,
        projectAccess
      )
    )
  if (
    [
      'GET /delivery/projects/:projectId/decisions',
      'GET /delivery/projects/:projectId/decisions/by-number/:number',
    ].includes(route)
  )
    return (
      allowed('run.read') &&
      matchesGrantedProject(
        input.organizationId,
        grant,
        input.params.projectId,
        reach,
        projectAccess
      )
    )
  if (
    [
      'GET /delivery/decisions/:decisionId',
      'GET /delivery/plans/:planId/decisions',
      'GET /delivery/plans/:planId/decisions/by-number/:number',
      'GET /delivery/phases/:phaseId/decisions',
      'GET /delivery/runs/:runId/decisions',
      // A worker reads approvals and can never record or withdraw one.
      'GET /delivery/plans/:planId/approvals',
      'GET /delivery/goals/:goalId/approvals',
      'GET /delivery/approvals/:approvalId',
    ].includes(route)
  )
    return allowed('run.read')
  if (route === 'PATCH /issues/:issueRef') {
    if (typeof input.params.issueRef !== 'string') return false
    if (
      Object.keys(input.body).some(
        (key) => key !== 'status' && key !== 'expectedRevision'
      )
    )
      return (
        allowed('issue.update') &&
        !('projectId' in input.body) &&
        !('parentIssueId' in input.body) &&
        input.body.actorUserId == null &&
        input.body.actor == null &&
        (input.body.status === undefined || allowed('issue.transition')) &&
        scope.canWriteIssue(input.params.issueRef)
      )
    if (typeof input.body.status !== 'string') return false
    if (allowed('issue.transition'))
      return scope.canWriteIssue(input.params.issueRef)
    if (
      !orchestrator &&
      !['in_progress', 'in_review'].includes(input.body.status)
    )
      return allowedIssueWrite(input.params.issueRef, 'issue.transition')
    return allowedIssueWrite(input.params.issueRef, 'issue.transition.assigned')
  }
  if (
    (orchestrator || crossProject) &&
    route === 'POST /issues/:issueRef/sub-issues'
  )
    return (
      allowed('issue.create') &&
      typeof input.params.issueRef === 'string' &&
      scope.canWriteIssue(input.params.issueRef)
    )
  // A check answers for a create, so it takes the permission of one.
  const createsIssue =
    route === 'POST /issues' || route === 'POST /issues/check'
  if (orchestrator && createsIssue && !crossProject)
    return (
      allowed('issue.create') &&
      input.body.actorUserId == null &&
      (await matchesGrantedProject(
        input.organizationId,
        grant,
        input.body.projectId,
        reach,
        'write'
      )) &&
      (input.body.parentIssueId == null ||
        (typeof input.body.parentIssueId === 'string' &&
          (await scope.canWriteIssue(input.body.parentIssueId))))
    )
  if (beyondRole && createsIssue)
    return (
      allowed('issue.create') &&
      input.body.actorUserId == null &&
      (await matchesGrantedProject(
        input.organizationId,
        grant,
        input.body.projectId,
        reach,
        'write'
      ))
    )
  if (
    route === 'GET /issues/:issueRef/development-links' ||
    route === 'POST /issues/:issueRef/development-links'
  ) {
    const capability =
      input.method === 'GET' ? 'issue.read' : 'development_link.create.assigned'
    if (!allowed(capability) || typeof input.params.issueRef !== 'string')
      return false
    if (
      input.method === 'POST' &&
      (input.body.executionId !== grant.executionId ||
        input.body.runId !== grant.runId)
    )
      return false
    return input.method === 'GET'
      ? scope.canReadIssue(input.params.issueRef)
      : scope.canWriteIssue(input.params.issueRef)
  }
  if (route === 'PUT /projects/:projectId/docs/policy')
    return (
      allowed('documentation.manage') &&
      matchesGrantedProject(
        input.organizationId,
        grant,
        input.params.projectId,
        reach,
        projectAccess
      )
    )
  // Documentation exceptions (D10) release a completion hold: manage only.
  if (route === 'POST /projects/:projectId/docs/runs/:runId/exception')
    return (
      allowed('documentation.manage') &&
      matchesGrantedProject(
        input.organizationId,
        grant,
        input.params.projectId,
        reach,
        projectAccess
      )
    )
  // Error annotations (D11): propose-only workers write drafts.
  if (route === 'PUT /projects/:projectId/docs/errors/:code')
    return (
      (allowed('documentation.propose') || allowed('documentation.manage')) &&
      matchesGrantedProject(
        input.organizationId,
        grant,
        input.params.projectId,
        reach,
        projectAccess
      )
    )
  // Discovered contracts (D05): a worker that may write docs posts what its
  // adapters found in its project's repository.
  if (route === 'POST /projects/:projectId/docs/contracts')
    return (
      (allowed('documentation.propose') || allowed('documentation.manage')) &&
      matchesGrantedProject(
        input.organizationId,
        grant,
        input.params.projectId,
        reach,
        projectAccess
      )
    )
  if (route === 'POST /projects/:projectId/docs/units') {
    if (
      !(await matchesGrantedProject(
        input.organizationId,
        grant,
        input.params.projectId,
        reach,
        projectAccess
      ))
    )
      return false
    if (
      input.body.executionId !== undefined &&
      input.body.executionId !== grant.executionId
    )
      return false
    if (orchestrator) {
      if (!allowed('documentation.manage')) return false
      input.body.executionId ??= grant.executionId
      return true
    }
    // Any worker holding propose or manage writes docs for its project,
    // whatever its Brief kind (D09). Propose-only writes stay Run drafts.
    if (!(allowed('documentation.propose') || allowed('documentation.manage')))
      return false
    const units = input.body.units
    if (!Array.isArray(units) || units.length === 0) return false
    const scopePaths = grant.briefScopePaths ?? []
    const forbiddenPaths = grant.briefForbiddenPaths ?? []
    const sourceAllowed = (sourcePath: string) => {
      if (scopePaths.length > 0)
        return isPathWithinBriefScope(sourcePath, {
          scopePaths,
          forbiddenPaths,
        })
      // A Brief without scopePaths accepts any repository-relative path.
      try {
        normalizeRepositoryPath(sourcePath)
      } catch {
        return false
      }
      return isPathWithinBriefScope(sourcePath, {
        scopePaths: ['**'],
        forbiddenPaths,
      })
    }
    for (const unit of units) {
      if (typeof unit !== 'object' || unit === null) return false
      const sources = (unit as { sources?: unknown }).sources
      if (!Array.isArray(sources) || sources.length === 0) return false
      for (const source of sources) {
        const sourcePath =
          typeof source === 'object' && source !== null
            ? (source as { path?: unknown }).path
            : undefined
        if (typeof sourcePath !== 'string' || !sourceAllowed(sourcePath))
          return false
      }
    }
    input.body.executionId ??= grant.executionId
    return true
  }
  if (
    [
      'GET /projects/:projectId/docs/pages',
      'GET /projects/:projectId/docs/pages/by-key',
      'GET /projects/:projectId/docs/pages/:pageRef',
      'GET /projects/:projectId/docs/publications',
      'GET /projects/:projectId/docs/publications/:publicationRef',
      'GET /projects/:projectId/docs/search',
      'GET /projects/:projectId/docs/coverage/contracts',
      'GET /projects/:projectId/docs/entities/by-key',
      'GET /projects/:projectId/docs/errors',
      'GET /projects/:projectId/docs/errors/by-code',
    ].includes(route)
  )
    return (
      allowed('documentation.read') &&
      matchesGrantedProject(
        input.organizationId,
        grant,
        input.params.projectId,
        referenceReach,
        'read'
      )
    )
  if (
    [
      'POST /projects/:projectId/docs/check',
      'GET /projects/:projectId/docs/gaps',
      'GET /projects/:projectId/docs/catalog',
      'GET /projects/:projectId/docs/policy',
      'GET /projects/:projectId/docs/policy/effective',
    ].includes(route)
  )
    return (
      allowed('documentation.read') &&
      matchesGrantedProject(
        input.organizationId,
        grant,
        input.params.projectId,
        reach,
        projectAccess
      )
    )
  if (
    [
      'GET /projects/:projectId/software-entities',
      'GET /projects/:projectId/software-entities/:entityRef',
      'GET /projects/:projectId/software-entities/:entityRef/detail',
      'GET /projects/:projectId/software-entities/:entityRef/understanding',
      'GET /projects/:projectId/statements',
      'GET /projects/:projectId/statements/:id',
      'GET /projects/:projectId/statements/:id/history',
      'GET /projects/:projectId/examples',
      'GET /projects/:projectId/examples/:id',
      'GET /projects/:projectId/settings',
      'GET /projects/:projectId/settings/:entityRef',
      'GET /projects/:projectId/lifecycles',
      'GET /projects/:projectId/lifecycles/:entityRef',
      'GET /projects/:projectId/walkthroughs',
      'GET /projects/:projectId/walkthroughs/:id',
      'GET /projects/:projectId/behaviour-changes',
      'GET /projects/:projectId/behaviour-changes/:id',
    ].includes(route)
  )
    return (
      allowed('software.read') &&
      matchesGrantedProject(
        input.organizationId,
        grant,
        input.params.projectId,
        reach,
        projectAccess
      )
    )
  if (
    [
      'POST /projects/:projectId/statements',
      'PATCH /projects/:projectId/statements/:id',
      'POST /projects/:projectId/examples',
      'PATCH /projects/:projectId/examples/:id',
      'PUT /projects/:projectId/settings',
      'PUT /projects/:projectId/lifecycles',
      'POST /projects/:projectId/walkthroughs',
      'PATCH /projects/:projectId/walkthroughs/:id',
      'POST /projects/:projectId/behaviour-changes',
      'PATCH /projects/:projectId/behaviour-changes/:id',
      'POST /projects/:projectId/behaviour-changes/check',
      'POST /projects/:projectId/behaviour-changes/plan-check',
      'POST /projects/:projectId/behaviour-changes/pr-check',
    ].includes(route)
  )
    return (
      (allowed('software_change.propose') || allowed('software.manage')) &&
      matchesGrantedProject(
        input.organizationId,
        grant,
        input.params.projectId,
        reach,
        projectAccess
      )
    )
  if (route === 'GET /glossary-terms') {
    if (!allowed('software.read')) return false
    if (input.query?.project !== undefined)
      return matchesGrantedProject(
        input.organizationId,
        grant,
        input.query.project,
        reach,
        projectAccess
      )
    if (input.query?.shared === 'true' || input.query?.shared === true)
      return true
    return orchestrator
  }
  if (route === 'GET /glossary-terms/:id') {
    if (!allowed('software.read') || typeof input.params.id !== 'string')
      return false
    const term = await findTermProjectId(input.organizationId, input.params.id)
    if (!term.found) return false
    return term.projectId === null || term.projectId === grant.projectId
  }
  if (route === 'POST /glossary-terms') {
    if (input.body.project == null) return false
    return (
      (allowed('software_change.propose') || allowed('software.manage')) &&
      matchesGrantedProject(
        input.organizationId,
        grant,
        input.body.project,
        reach,
        projectAccess
      )
    )
  }
  if (route === 'PATCH /glossary-terms/:id') {
    if (typeof input.params.id !== 'string') return false
    const term = await findTermProjectId(input.organizationId, input.params.id)
    if (!term.found || term.projectId === null) return false
    return (
      (allowed('software_change.propose') || allowed('software.manage')) &&
      term.projectId === grant.projectId
    )
  }
  if (route === 'GET /knowledge-sources') {
    if (!allowed('software.read')) return false
    if (input.query?.repository !== undefined) {
      if (typeof input.query.repository !== 'string' || !input.query.repository)
        return false
      return isRepositoryInProject(
        input.organizationId,
        input.query.repository,
        grant.projectId
      )
    }
    return true
  }
  if (route === 'GET /knowledge-sources/:id') {
    if (!allowed('software.read') || typeof input.params.id !== 'string')
      return false
    return isKnowledgeSourceInProject(
      input.organizationId,
      input.params.id,
      grant.projectId
    )
  }
  if (route === 'PUT /knowledge-sources') {
    if (!orchestrator || !allowed('software.manage')) return false
    return isKnowledgeUpsertInProject(
      input.organizationId,
      grant.projectId,
      input.body
    )
  }
  if (route === 'POST /knowledge-sources/sync') {
    if (!orchestrator || !allowed('software.manage')) return false
    return isKnowledgeSyncInProject(
      input.organizationId,
      grant.projectId,
      input.body
    )
  }
  if (route === 'PATCH /knowledge-sources/:id') {
    if (
      !orchestrator ||
      !allowed('software.manage') ||
      typeof input.params.id !== 'string'
    )
      return false
    return isKnowledgeRebindInProject(
      input.organizationId,
      grant.projectId,
      input.params.id,
      input.body
    )
  }
  if (route === 'GET /projects/:projectId')
    return (
      allowed('projects.read') &&
      matchesGrantedProject(
        input.organizationId,
        grant,
        input.params.projectId,
        reach,
        projectAccess
      )
    )
  if (route === 'POST /delivery/harness-sessions')
    return (
      allowed('session.start') &&
      input.body.projectId === grant.projectId &&
      input.body.userId == null &&
      input.body.parentSessionId == null &&
      input.body.sourceRef === `delegated:${grant.executionId}`
    )
  return false
}
