import type {
  CallToolResult,
  ServerContext,
} from '@modelcontextprotocol/server'

import type { ProjectsOperatorClient } from '@876/projects/operator'

import { classifyFailure, errorCodeOf as codeOf } from '../live-guidance.js'
import { referenceFields } from '../tool-input.js'
import type { Operation } from '../operations/index.js'
import {
  notAuthorized,
  unknownAction,
  unknownResource,
  wrongTool,
  type OperationKind,
} from './messages.js'
import {
  operationId,
  sortActions,
  type GatewayDeps,
} from './tool-definition.js'

export const TOOL_FOR_ROUTE: Record<OperationKind, string> = {
  read: 'projects_read',
  write: 'projects_write',
  workflow: 'projects_workflow',
  context: 'projects_context',
  session: 'projects_session',
}

const errorCodeOf = (result: CallToolResult) =>
  codeOf(result as Parameters<typeof codeOf>[0])

/** A gateway-written error: the §5 text is the whole body. */
export function gatewayError(code: string, text: string): CallToolResult {
  return {
    isError: true,
    structuredContent: { error: { code, message: text } },
    content: [{ type: 'text', text }],
  }
}

import { appendErrorDetails } from '../format.js'

/** Human-readable text carried by any tool result or structured error. */
export const errorMessage = (result: CallToolResult): string => {
  const err = (
    result.structuredContent as
      | {
          error?: {
            message?: unknown
            param?: unknown
            description?: unknown
            details?: unknown
          }
        }
      | undefined
  )?.error
  if (typeof err?.message === 'string' && err.message) {
    return appendErrorDetails(err.message, err, '; ')
  }
  const first = (result.content ?? [])[0]
  return first && first.type === 'text' ? first.text : 'Error'
}

/** Not found, and not allowed, which read as the same thing so existence does not leak. */
export function isNotFoundOrForbidden(result: CallToolResult): boolean {
  if (!result.isError) return false
  const code = errorCodeOf(result)
  if (!code) return false
  return /not-found/.test(code) || classifyFailure(code) === 'unauthorized'
}

/** The credential itself was refused (revoked or expired), not just one action. */
export const isCredentialRejected = (result: CallToolResult): boolean =>
  result.isError === true && errorCodeOf(result) === 'auth/credential-rejected'

export function isUnauthorized(result: CallToolResult): boolean {
  const code = result.isError ? errorCodeOf(result) : null
  return code !== null && classifyFailure(code) === 'unauthorized'
}

/**
 * Replace the text of an authorization failure with the §5 "Not authorized"
 * text, keeping the error code and anything the wrappers appended.
 */
export function withNotAuthorizedText(
  result: CallToolResult,
  action: string,
  resource: string,
  ref?: string
): CallToolResult {
  if (
    !isUnauthorized(result) ||
    errorCodeOf(result) === 'auth/missing-caller-identity'
  )
    return result
  const text = notAuthorized(action, resource, ref, errorMessage(result))
  return {
    ...result,
    content: [{ type: 'text', text }, ...(result.content ?? []).slice(1)],
  }
}

/**
 * The Not authorized refusal when the caller's credential is no longer good
 * (a revoked token), or null. Tools that answer without dispatching an
 * operation check this first.
 */
export async function credentialRefusal(
  deps: GatewayDeps,
  action: string,
  resource: string
): Promise<CallToolResult | null> {
  const denied = await deps.registry.authenticate()
  return denied ? withNotAuthorizedText(denied, action, resource) : null
}

/** Actions the caller may use on a resource through one tool, in §4 order. */
export function allowedActions(
  deps: GatewayDeps,
  route: 'read' | 'write',
  resource: string
): string[] {
  return sortActions(
    deps.registry
      .allowedFor(deps.config, deps.getFeatures())
      .filter((op) => op.route === route && op.resource === resource)
      .map((op) => op.action)
  )
}

export function allowedResources(
  deps: GatewayDeps,
  route: 'read' | 'write'
): string[] {
  return [
    ...new Set(
      deps.registry
        .allowedFor(deps.config, deps.getFeatures())
        .filter((op) => op.route === route)
        .map((op) => op.resource)
    ),
  ].sort()
}

/**
 * The operation a read or write call names, or the error to return: wrong
 * tool, operator-only, unknown resource or unknown action.
 */
export async function resolveOperation(
  deps: GatewayDeps,
  tool: 'read' | 'write',
  resource: string,
  action: string,
  extra: ServerContext
): Promise<{ op: Operation } | { result: CallToolResult }> {
  const op = deps.registry.get(operationId(resource, action))
  if (op) {
    if (op.route === 'cli')
      return { result: await deps.registry.dispatch(op.id, {}, extra) }
    if (op.route !== tool)
      return {
        result: gatewayError(
          'validation/wrong-tool',
          wrongTool(op.resource, op.action, op.route, TOOL_FOR_ROUTE[op.route])
        ),
      }
    return { op }
  }
  // `resource: "workflow", action: "docs.check"` names a workflow.
  const workflow =
    resource === 'workflow' ? deps.registry.get(action) : undefined
  if (workflow?.route === 'workflow')
    return {
      result: gatewayError(
        'validation/wrong-tool',
        wrongTool(
          workflow.id.split('.')[0]!,
          workflow.id.split('.').slice(1).join('.'),
          'workflow',
          TOOL_FOR_ROUTE.workflow
        )
      ),
    }
  const actions = allowedActions(deps, tool, resource)
  if (actions.length === 0)
    return {
      result: gatewayError(
        'validation/unknown-resource',
        unknownResource(resource, allowedResources(deps, tool))
      ),
    }
  return {
    result: gatewayError(
      'validation/unknown-action',
      unknownAction(resource, action, actions)
    ),
  }
}

/** The gateway tool that runs an operation (never called for route `cli`). */
export const toolFor = (op: Operation): string =>
  TOOL_FOR_ROUTE[op.route as OperationKind] ?? 'projects_describe'

/** The id prefix of each kind of record an input can name. */
const ID_PREFIX: Readonly<Record<string, string>> = {
  project: 'prj_',
  issue: 'iss_',
  goal: 'ms_',
  run: 'imprun_',
  brief: 'impbrf_',
}

/**
 * Resolves each published reference whose handler wants an id (`projectId`,
 * `goalId`, `issueId`, `planId`, `runId`, `briefId`) from a key, slug or id.
 * A Plan is passed as given: the API reads it by key or id within its project.
 */
export function createReferenceResolver(
  client: ProjectsOperatorClient,
  organizationId: string
) {
  const lookups: Record<
    string,
    (ref: string) => Promise<{ id: string } | { error: string }>
  > = {
    project: async (ref) =>
      idOf(await client.projects.retrieve(organizationId, ref)),
    issue: async (ref) => idOf(await client.issues.retrieve(organizationId, ref)),
    goal: async (ref) => idOf(await client.goals.retrieve(organizationId, ref)),
    run: async (ref) =>
      idOf(await client.delivery.runs.retrieve(organizationId, ref)),
    brief: async (ref) =>
      idOf(await client.delivery.briefs.retrieve(organizationId, ref)),
  }
  return async (op: Operation, input: unknown): Promise<{ value: unknown }> => {
    const fields = referenceFields(op.inputSchema).filter(
      (field) => field.internal.endsWith('Id') && lookups[field.published]
    )
    if (!fields.length || !input || typeof input !== 'object')
      return { value: input }
    const value = { ...(input as Record<string, unknown>) }
    for (const { published } of fields) {
      const ref = value[published]
      if (typeof ref !== 'string' || ref.startsWith(ID_PREFIX[published]!))
        continue
      // A reference that cannot be read here goes on as given: the operation
      // answers for it, and its own checks see text that matches no grant.
      const found = await lookups[published]!(ref).catch(() => null)
      if (found && 'id' in found) value[published] = found.id
    }
    return { value }
  }
}

const idOf = (result: {
  data: unknown
  error: { message: string } | null
}): { id: string } | { error: string } => {
  const data = result.data as { id?: unknown } | null
  if (result.error || typeof data?.id !== 'string')
    return { error: result.error?.message ?? 'Not found.' }
  return { id: data.id }
}
