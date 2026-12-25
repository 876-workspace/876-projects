import type { AgentFeatures } from '@876/projects/agent-configuration'
import type {
  CallToolResult,
  ServerContext,
} from '@modelcontextprotocol/server'
import { z } from 'zod'

import type { Config } from '../config.js'
import { TOOL_FEATURES, toolFeatureEnabled } from '../feature-policy.js'
import { toolError } from '../format.js'
import { deferredInputError, inputError } from '../lenient.js'
import { policyPreview, toolPolicyDenial } from '../tool-authorization.js'
import type { Operation } from './types.js'

// Resolve the hosted Customers names to the same registered operation so the
// gateway applies its existing route, schema, and authority checks.
const customersOperationAliases = new Map([
  ['customers.get_triage_context', 'client_request.get_triage_context'],
  ['customers.draft_request_triage', 'client_request.draft_triage'],
  ['customers.get_estimate_context', 'change_order.get_estimate_context'],
  ['customers.draft_change_order_impact', 'change_order.draft_impact'],
  ['customers.check_issue_delegation', 'issue.check_client_delegation'],
  ['customers.document_register_list', 'document_register.list'],
  ['customers.document_register_retrieve', 'document_register.get'],
  ['customers.document_register_create', 'document_register.create'],
  ['customers.document_register_update', 'document_register.update'],
  ['customers.document_register_delete', 'document_register.delete'],
])

export type OperationRegistry = {
  /** Store an operation; throws on a duplicate id unless the route is `context`. */
  add(op: Operation): void
  /** The operation with this id (the first registered one for a shared `context` id). */
  get(id: string): Operation | undefined
  /** Every operation, sorted by id, then by registered name. */
  list(): Operation[]
  byResource(resource: string): Operation[]
  /** The operation registered under this tool name. */
  byRegisteredName(name: string): Operation | undefined
  /**
   * Check that the caller's credential is still good (a delegation token can
   * be revoked after startup). Null means it is; otherwise the refusal.
   */
  authenticate(): Promise<CallToolResult | null>
  /** Operations whose feature is on and whose tool-level authority allows the principal. */
  allowedFor(config: Config, features: AgentFeatures): Operation[]
  /**
   * Validate input against the operation's schema without running it. A
   * failure is the same invalid-input result `dispatch` returns, including the
   * schema on the first failure per operation per connection.
   */
  validate(
    id: string,
    args: unknown
  ): Promise<
    { ok: true; value: unknown } | { ok: false; result: CallToolResult }
  >
  /** Validate and run an operation through its fully wrapped handler. */
  dispatch(
    id: string,
    args: unknown,
    extra: ServerContext
  ): Promise<CallToolResult>
  /**
   * Like `dispatch` for an operation already looked up, so one of several
   * operations that share an id (route `context`) can be chosen by name.
   */
  dispatchOperation(
    op: Operation,
    args: unknown,
    extra: ServerContext
  ): Promise<CallToolResult>
}

export type OperationRegistryOptions = {
  /** Current feature flags; defaults to every feature the tool policy leaves on. */
  features?: () => AgentFeatures
  /** The caller's configuration, so a refused caller is refused before input is validated. */
  config?: Config
  /** Re-verifies the caller's credential; null when it is still good. */
  authenticate?: () => Promise<CallToolResult | null>
  /**
   * Turns each key or slug that names a record into its id, once, before the
   * operation runs, so permission checks see the id.
   */
  resolveReferences?: (
    op: Operation,
    input: unknown
  ) => Promise<{ value: unknown } | { result: CallToolResult }>
}

const byIdThenName = (a: Operation, b: Operation) =>
  a.id < b.id
    ? -1
    : a.id > b.id
      ? 1
      : a.registeredName.localeCompare(b.registeredName)

/** Compact JSON Schema of an operation's input, without the `$schema` marker. */
export function compactInputSchema(op: Operation): string {
  const schema = z.toJSONSchema(op.inputSchema, {
    io: 'input',
    unrepresentable: 'any',
  }) as Record<string, unknown>
  delete schema.$schema
  return JSON.stringify(schema)
}

function formatIssues(
  issues: readonly {
    path?: readonly unknown[]
    message: string
    code?: string
  }[],
  op: Operation,
  args: unknown
): string {
  if (issues.length > 0 && issues.every((issue) => issue.code))
    return inputError(new z.ZodError(issues as never), op.inputSchema, args)
  return issueLines(issues)
}

function issueLines(
  issues: readonly { path?: readonly unknown[]; message: string }[]
) {
  return issues
    .map((issue) => {
      const path = (issue.path ?? [])
        .map((part) =>
          typeof part === 'object' && part !== null && 'key' in part
            ? String((part as { key: unknown }).key)
            : String(part)
        )
        .join('.')
      return `${path || 'input'}: ${issue.message}`
    })
    .join('\n')
}

export function createOperationRegistry(
  options: OperationRegistryOptions = {}
): OperationRegistry {
  const operations: Operation[] = []
  const byId = new Map<string, Operation>()
  const byName = new Map<string, Operation>()
  const schemaShown = new Set<string>()

  const label = (op: Operation) => `${op.resource}.${op.action}`

  async function validate(
    op: Operation,
    args: unknown
  ): Promise<{ value: unknown } | { message: string }> {
    // The wrapped schema carries the input forgiveness a direct call gets, so
    // validate through its standard-schema entry rather than `safeParse`.
    const result = await op.inputSchema['~standard'].validate(args ?? {})
    if (result.issues) return { message: formatIssues(result.issues, op, args) }
    const deferred = deferredInputError(result.value)
    if (deferred) return { message: deferred }
    return { value: result.value }
  }

  async function validateOperation(
    op: Operation,
    args: unknown
  ): Promise<
    { ok: true; value: unknown } | { ok: false; result: CallToolResult }
  > {
    const checked = await validate(op, args)
    if (!('message' in checked)) return { ok: true, value: checked.value }
    const first = !schemaShown.has(op.id)
    schemaShown.add(op.id)
    return {
      ok: false,
      result: toolError(
        'validation/invalid-arguments',
        first
          ? `Invalid input for ${label(op)}: ${checked.message}\nInput schema:\n${compactInputSchema(op)}`
          : `Invalid input for ${label(op)}: ${checked.message}. projects_describe returns the schema.`
      ),
    }
  }

  const registry: OperationRegistry = {
    add(op) {
      if (byName.has(op.registeredName))
        throw new Error(`Tool "${op.registeredName}" is registered twice.`)
      if (byId.has(op.id) && op.route !== 'context')
        throw new Error(
          `Operation "${op.id}" is registered twice (${byId.get(op.id)!.registeredName}, ${op.registeredName}).`
        )
      operations.push(op)
      byName.set(op.registeredName, op)
      if (!byId.has(op.id)) byId.set(op.id, op)
    },
    get: (id) =>
      byId.get(id) ?? byId.get(customersOperationAliases.get(id) ?? id),
    byRegisteredName: (name) => byName.get(name),
    list: () => [...operations].sort(byIdThenName),
    byResource: (resource) =>
      operations.filter((op) => op.resource === resource).sort(byIdThenName),
    authenticate: async () => (await options.authenticate?.()) ?? null,
    allowedFor(config, features) {
      return registry
        .list()
        .filter(
          (op) =>
            toolFeatureEnabled(op.registeredName, features) &&
            policyPreview(op.registeredName, config).allowed
        )
    },
    async validate(id, args) {
      const op = registry.get(id)
      if (!op)
        return {
          ok: false,
          result: toolError(
            'validation/unknown-operation',
            `Unknown operation "${id}". projects_describe lists the operations you may use.`
          ),
        }
      return validateOperation(op, args)
    },
    async dispatch(id, args, extra) {
      const op = registry.get(id)
      // The gateway tools resolve resource and action first and answer with the
      // agent-text §5 unknown resource/action text, which needs the caller's
      // allowed list. This id-level text is only reached by internal callers.
      if (!op)
        return toolError(
          'validation/unknown-operation',
          `Unknown operation "${id}". projects_describe lists the operations you may use.`
        )
      return registry.dispatchOperation(op, args, extra)
    },
    async dispatchOperation(op, args, extra) {
      if (op.route === 'cli')
        return toolError(
          'validation/operator-only',
          `${op.resource.replaceAll('_', ' ')} is an operator action and is not available to agents. A person can run: ${op.cli ?? 'eight76'}.`
        )
      const feature = TOOL_FEATURES[op.registeredName]
      if (feature) {
        const features = options.features?.()
        if (features && !toolFeatureEnabled(op.registeredName, features))
          return toolError(
            'projects/feature-disabled',
            `${label(op)} is turned off for this organization (${feature}).`
          )
      }
      // Authorize before validating: a caller refused here must not learn the
      // input schema of an operation it may not use. The wrapped handler
      // runs the same check first and builds the refusal.
      if (options.config && toolPolicyDenial(options.config, op.registeredName))
        return op.handler(args, extra)
      const checked = await validateOperation(op, args)
      if (!checked.ok) return checked.result
      const resolved = options.resolveReferences
        ? await options.resolveReferences(op, checked.value)
        : { value: checked.value }
      if ('result' in resolved) return resolved.result
      return op.handler(resolved.value, extra)
    },
  }
  return registry
}
