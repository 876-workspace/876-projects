import type {
  CallToolResult,
  ServerContext,
} from '@modelcontextprotocol/server'

import { classifyFailure, errorCodeOf as codeOf } from '../live-guidance.js'
import type { Operation } from '../operations/index.js'
import {
  notAuthorized,
  searchWithList,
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
  const hint = action === 'search' ? searchHint(deps, resource, actions) : ''
  return {
    result: gatewayError(
      'validation/unknown-action',
      `${unknownAction(resource, action, actions)}${hint}`
    ),
  }
}

const PAGING_INPUTS = new Set([
  'limit',
  'cursor',
  'startingAfter',
  'starting_after',
  'after',
])

/** For a resource without `search`: the list and the filter that replace it. */
function searchHint(
  deps: GatewayDeps,
  resource: string,
  actions: readonly string[]
): string {
  if (!actions.includes('list')) return ''
  const op = deps.registry.get(operationId(resource, 'list'))
  if (!op) return ''
  const inputs = Object.keys(op.inputSchema.shape)
  return ` ${searchWithList(
    ['q', 'query', 'search'].find((key) => inputs.includes(key)),
    inputs.filter((key) => !PAGING_INPUTS.has(key))
  )}`
}

/** The gateway tool that runs an operation (never called for route `cli`). */
export const toolFor = (op: Operation): string =>
  TOOL_FOR_ROUTE[op.route as OperationKind] ?? 'projects_describe'
