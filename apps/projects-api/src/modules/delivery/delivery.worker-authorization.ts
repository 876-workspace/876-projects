import {
  ROLE_CAPABILITIES,
  type AgentCapability,
} from '@876/projects/agent-authority'
import { verifyDelegationToken } from './delivery.delegation-service.js'
import {
  retrieveExecution,
  retrieveCheck,
} from './delivery.execution-service.js'
import { retrieveSession } from '../harness-sessions/index.js'
import { retrieve as retrieveIssue } from '../issues/index.js'
import { retrieveBrief } from './delivery.plan-service.js'
import type { DelegationTokenClaims } from '@876/projects/contracts'
import {
  docsApplyInputSchema,
  docsContextInputSchema,
} from '@876/projects/contracts'

type WorkerRequest = {
  organizationId: string
  token: string
  method: string
  route: string
  params: Record<string, unknown>
  body: Record<string, unknown>
  onAuthorized?: (executionId: string) => void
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
  if (permitted) input.onAuthorized?.(verified.data.executionId)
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
  const capabilities = new Set(grant.capabilities ?? ROLE_CAPABILITIES.worker)
  const allowed = (capability: AgentCapability) => capabilities.has(capability)
  const route = `${input.method} ${input.route}`
  if (route === 'POST /delivery/resume') {
    const execution = await retrieveExecution(
      input.organizationId,
      grant.executionId
    )
    if (execution.error || !execution.data.harnessSessionId) return false
    const session = await retrieveSession(
      input.organizationId,
      execution.data.harnessSessionId
    )
    const native = input.body.nativeSession
    const issue =
      typeof input.body.ref === 'string'
        ? await retrieveIssue(input.organizationId, input.body.ref)
        : null
    return (
      allowed('execution.self.write') &&
      input.body.executionId === grant.executionId &&
      (input.body.runId === undefined || input.body.runId === grant.runId) &&
      (input.body.ref === undefined ||
        (issue?.error === null && grant.issueIds.includes(issue.data.id))) &&
      session.error === null &&
      typeof native === 'object' &&
      native !== null &&
      'sessionId' in native &&
      native.sessionId === session.data.externalSessionId &&
      'harness' in native &&
      native.harness === session.data.harnessKey
    )
  }
  if (route === 'POST /delivery/delegation-tokens/verify')
    return input.body.token === input.token
  if (route === 'GET /guidance/:slug') return allowed('projects.read')
  if (route === 'POST /projects/:projectId/docs/context') {
    const parsed = docsContextInputSchema.safeParse(input.body)
    return (
      allowed('documentation.read') &&
      input.params.projectId === grant.projectId &&
      parsed.success &&
      (parsed.data.runId == null || parsed.data.runId === grant.runId) &&
      (parsed.data.issueId == null ||
        grant.issueIds.includes(parsed.data.issueId))
    )
  }
  if (route === 'POST /projects/:projectId/docs/apply') {
    if (
      !allowed('documentation.propose') ||
      input.params.projectId !== grant.projectId
    )
      return false
    const parsed = docsApplyInputSchema.safeParse(input.body)
    if (!parsed.success || parsed.data.runId !== grant.runId) return false
    const operation = parsed.data
    // A delegated execution cannot manufacture a human waiver or another author's evidence.
    if (operation.operation === 'waive') return false
    if (operation.operation === 'patch')
      return (
        operation.executionId === grant.executionId &&
        operation.draftedBy.kind === 'execution' &&
        operation.draftedBy.id === grant.executionId
      )
    return (
      operation.actor.kind === 'execution' &&
      operation.actor.id === grant.executionId
    )
  }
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
      'GET /delivery/runs/:runId/context/compact',
      'GET /delivery/runs/:runId/plan',
      'GET /delivery/runs/:runId/tasks',
      'GET /delivery/runs/:runId/steps',
      'GET /delivery/runs/:runId/verifications',
      'GET /delivery/runs/:runId/reconciliation-obligations',
    ].includes(route)
  )
    return allowed('run.read') && input.params.runId === grant.runId
  if (
    route === 'GET /delivery/executions/:executionId' ||
    route === 'GET /delivery/executions/:executionId/reports' ||
    route === 'GET /delivery/executions/:executionId/admission'
  )
    return (
      allowed('execution.self.read') &&
      input.params.executionId === grant.executionId
    )
  if (route === 'PATCH /delivery/executions/:executionId') {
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
  )
    return (
      allowed('delivery.self.create') &&
      input.params.executionId === grant.executionId
    )
  if (
    route === 'GET /delivery/briefs/:briefId/context' ||
    route === 'GET /delivery/briefs/:briefId'
  ) {
    if (!allowed('run.read') || typeof input.params.briefId !== 'string')
      return false
    const execution = await retrieveExecution(
      input.organizationId,
      grant.executionId
    )
    if (execution.error || execution.data.briefId !== input.params.briefId)
      return false
    const brief = await retrieveBrief(
      input.organizationId,
      input.params.briefId
    )
    return !brief.error && brief.data.runId === grant.runId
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
  if (route === 'GET /issues/:issueRef') {
    if (!allowed('issue.read') || typeof input.params.issueRef !== 'string')
      return false
    const issue = await retrieveIssue(
      input.organizationId,
      input.params.issueRef
    )
    return !issue.error && grant.issueIds.includes(issue.data.id)
  }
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
    const issue = await retrieveIssue(
      input.organizationId,
      input.params.issueRef
    )
    return !issue.error && grant.issueIds.includes(issue.data.id)
  }
  if (route === 'GET /projects/:projectId')
    return (
      allowed('projects.read') && input.params.projectId === grant.projectId
    )
  if (route === 'POST /delivery/harness-sessions')
    return (
      allowed('session.start') &&
      input.body.projectId === grant.projectId &&
      input.body.userId == null &&
      input.body.parentSessionId == null &&
      input.body.sourceRef === `delegated:${grant.executionId}`
    )
  if (
    route === 'GET /delivery/harness-sessions/:sessionId' ||
    route === 'POST /delivery/runs/:runId/tasks/sync' ||
    route === 'POST /delivery/runs/:runId/native-checklists'
  ) {
    const execution = await retrieveExecution(
      input.organizationId,
      grant.executionId
    )
    if (execution.error || !execution.data.harnessSessionId) return false
    if (route.startsWith('GET'))
      return (
        allowed('execution.self.read') &&
        input.params.sessionId === execution.data.harnessSessionId
      )
    const source = input.body.source
    return (
      allowed('issue.progress.write') &&
      input.params.runId === grant.runId &&
      typeof source === 'object' &&
      source !== null &&
      'sessionId' in source &&
      source.sessionId === execution.data.harnessSessionId
    )
  }
  if (
    [
      'POST /delivery/harness-sessions/:sessionId/presence/start',
      'POST /delivery/harness-sessions/:sessionId/presence',
      'POST /delivery/harness-sessions/:sessionId/presence/failure',
    ].includes(route)
  ) {
    if (!allowed('execution.self.write')) return false
    const execution = await retrieveExecution(
      input.organizationId,
      grant.executionId
    )
    return (
      !execution.error &&
      execution.data.harnessSessionId === input.params.sessionId &&
      (input.body.executionId === undefined ||
        input.body.executionId === grant.executionId)
    )
  }
  return false
}
