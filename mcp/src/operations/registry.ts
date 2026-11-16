import type { AgentFeatures } from '@876/projects/agent-configuration'
import type {
  CallToolResult,
  ServerContext,
} from '@modelcontextprotocol/server'
import { z } from 'zod'

import type { Config } from '../config.js'
import { TOOL_FEATURES, toolFeatureEnabled } from '../feature-policy.js'
import { toolError } from '../format.js'
import { deferredInputError } from '../lenient.js'
import { policyPreview } from '../tool-authorization.js'
import type { Operation } from './types.js'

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
  /** Operations whose feature is on and whose tool-level authority allows the principal. */
  allowedFor(config: Config, features: AgentFeatures): Operation[]
  /** Validate and run an operation through its fully wrapped handler. */
  dispatch(
    id: string,
    args: unknown,
    extra: ServerContext
  ): Promise<CallToolResult>
}

export type OperationRegistryOptions = {
  /** Current feature flags; defaults to every feature the tool policy leaves on. */
  features?: () => AgentFeatures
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
    if (result.issues) return { message: issueLines(result.issues) }
    const deferred = deferredInputError(result.value)
    if (deferred) return { message: deferred }
    return { value: result.value }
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
    get: (id) => byId.get(id),
    byRegisteredName: (name) => byName.get(name),
    list: () => [...operations].sort(byIdThenName),
    byResource: (resource) =>
      operations.filter((op) => op.resource === resource).sort(byIdThenName),
    allowedFor(config, features) {
      return registry
        .list()
        .filter(
          (op) =>
            toolFeatureEnabled(op.registeredName, features) &&
            policyPreview(op.registeredName, config).allowed
        )
    },
    async dispatch(id, args, extra) {
      const op = byId.get(id)
      if (!op)
        return toolError(
          'validation/unknown-operation',
          `Unknown operation "${id}".`
        )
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
      const checked = await validate(op, args)
      if ('message' in checked) {
        const first = !schemaShown.has(op.id)
        schemaShown.add(op.id)
        return toolError(
          'validation/invalid-arguments',
          first
            ? `Invalid input for ${label(op)}: ${checked.message}\nInput schema:\n${compactInputSchema(op)}`
            : `Invalid input for ${label(op)}: ${checked.message}. projects_describe returns the schema.`
        )
      }
      return op.handler(checked.value, extra)
    },
  }
  return registry
}
