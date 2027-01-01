import type { FleetContext } from '@876/agent-runtime'
import type {
  CallToolResult,
  McpServer,
  ServerContext,
  ToolAnnotations,
} from '@modelcontextprotocol/server'
import { z } from 'zod'

import type { AgentFeatures } from '@876/projects/agent-configuration'
import type {
  FleetDigest,
  FleetDigestCaller,
  QuotaCheckIn,
} from '@876/projects'
import type { Config } from '../config.js'
import { toolError } from '../format.js'
import { deferredInputError, lenientSchema } from '../lenient.js'
import type { OperationRegistry } from '../operations/index.js'

/** What every gateway tool handler needs. */
export type GatewayDeps = {
  registry: OperationRegistry
  config: Config
  getFeatures: () => AgentFeatures
  touchActivity?: (sessionId: string) => Promise<boolean>
  readFleetContext?: () => Promise<FleetContext>
  readQuota?: () => Promise<QuotaCheckIn>
  /** The fleet digest for the caller; null when the server cannot be read. */
  readFleetDigest?: (caller: FleetDigestCaller) => Promise<FleetDigest | null>
  /** The orchestrator's line about outside pull requests; null when none wait. */
  readOutsidePullRequests?: (projectId?: string) => Promise<string | null>
}

/** A gateway tool: text from guidance/tools.json, an input schema, a handler. */
export type GatewayToolSpec<S extends z.ZodType> = {
  name: string
  title: string
  description: string
  annotations: ToolAnnotations
  inputSchema: S
  /** A top-level enum field the server accepts any string for at runtime. */
  relaxEnum?: { key: string; placeholder: string }
  /**
   * Another name accepted for a top-level field when that field is missing or
   * holds the same value, or for that field in each entry of the named array
   * field. The published schema keeps the field's own name.
   */
  alsoNamed?: { name: string; field: string; in?: string }
}

/** The call with a field sent under its other name; unchanged when they differ. */
function withFieldName(
  value: unknown,
  { name, field, in: list }: { name: string; field: string; in?: string }
): unknown {
  if (value === null || typeof value !== 'object') return value
  if (list !== undefined) {
    const items = (value as Record<string, unknown>)[list]
    if (!Array.isArray(items)) return value
    const mapped = items.map((item) => withFieldName(item, { name, field }))
    return mapped.every((item, index) => item === items[index])
      ? value
      : { ...value, [list]: mapped }
  }
  if (!(name in value)) return value
  const { [name]: other, ...rest } = value as Record<string, unknown>
  if (rest[field] === undefined) return { ...rest, [field]: other }
  return rest[field] === other ? rest : value
}

const withoutSchemaMarker = (schema: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(schema).filter(([key]) => key !== '$schema')
  )

/**
 * The schema a gateway tool registers: the lenient adapter the legacy tools
 * use (so common spellings are forgiven and a failure is deferred to the
 * handler), and an emitted JSON Schema without a `$schema` marker. With
 * `relaxEnum`, a string outside that top-level enum is accepted at runtime
 * while the advertised schema keeps its enum. `alsoNamed` works the same way
 * for one field name.
 */
export function gatewaySchema<S extends z.ZodType>(
  schema: S,
  {
    relaxEnum,
    alsoNamed,
  }: Pick<GatewayToolSpec<S>, 'relaxEnum' | 'alsoNamed'> = {}
): S {
  const lenient = lenientSchema(schema, { deferErrors: true })
  const standard = lenient['~standard'] as unknown as {
    validate(value: unknown): unknown
    jsonSchema: {
      input(options: unknown): Record<string, unknown>
      output(options: unknown): Record<string, unknown>
    }
  }
  const result = schema.clone()
  Object.defineProperty(result, '~standard', {
    value: {
      ...standard,
      jsonSchema: {
        input: (options: unknown) =>
          withoutSchemaMarker(standard.jsonSchema.input(options)),
        output: (options: unknown) =>
          withoutSchemaMarker(standard.jsonSchema.output(options)),
      },
      validate(given: unknown) {
        const value = alsoNamed ? withFieldName(given, alsoNamed) : given
        if (
          relaxEnum &&
          value !== null &&
          typeof value === 'object' &&
          typeof (value as Record<string, unknown>)[relaxEnum.key] === 'string'
        ) {
          const original = (value as Record<string, unknown>)[relaxEnum.key]
          const probe = {
            ...(value as Record<string, unknown>),
            [relaxEnum.key]: relaxEnum.placeholder,
          }
          const checked = standard.validate(probe)
          const restore = (out: unknown) => {
            if (!out || typeof out !== 'object' || !('value' in out)) return out
            const parsed = out.value
            if (!parsed || typeof parsed !== 'object' || deferredInputError(parsed))
              return out
            // Preserve the WeakMap identity used for deferred input diagnostics.
            const args = parsed as Record<string, unknown>
            args[relaxEnum.key] = original
            return out
          }
          return checked instanceof Promise
            ? checked.then(restore)
            : restore(checked)
        }
        return standard.validate(value)
      },
    },
  })
  return result
}

/**
 * Register a gateway tool on the raw server (the operations behind it are
 * already wrapped). Input is validated by the lenient adapter the legacy
 * tools use; a failure becomes a tool error from the handler, not a protocol
 * error. No `outputSchema` is declared (D05).
 */
export function registerGatewayTool<S extends z.ZodType>(
  server: McpServer,
  spec: GatewayToolSpec<S>,
  handler: (args: z.output<S>, extra: ServerContext) => Promise<CallToolResult>
) {
  return server.registerTool(
    spec.name,
    {
      title: spec.title,
      description: spec.description,
      annotations: spec.annotations,
      inputSchema: gatewaySchema(spec.inputSchema, spec),
    },
    (async (args: unknown, extra: ServerContext) => {
      const message = deferredInputError(args)
      if (message) return toolError('validation/invalid-arguments', message)
      return handler(args as z.output<S>, extra)
    }) as never
  )
}

/** `{ resource, action }` as the id the registry knows. */
export const operationId = (resource: string, action: string) =>
  `${resource}.${action}`

export const ACTION_ORDER = [
  'get',
  'list',
  'search',
  'history',
  'create',
  'update',
  'link',
  'unlink',
  'transition',
  'delete',
] as const

/** Sort actions in the §4 order: the named ones first, then alphabetically. */
export function sortActions(actions: readonly string[]): string[] {
  const rank = (action: string) => {
    const index = (ACTION_ORDER as readonly string[]).indexOf(action)
    return index < 0 ? ACTION_ORDER.length : index
  }
  return [...actions].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
}

/**
 * A free-form JSON object. Its JSON Schema is `{ type: "object" }` with the
 * description, the way guidance/tools.json spells it.
 */
export const looseObject = (description: string) =>
  z
    .any()
    .refine(
      (value) =>
        typeof value === 'object' && value !== null && !Array.isArray(value),
      { message: 'expected an object' }
    )
    .meta({ type: 'object', description }) as unknown as z.ZodType<
    Record<string, unknown>
  >

/** An integer whose JSON Schema is `{ type: "integer" }`, without Zod's safe-integer bounds. */
export const plainInteger = (description: string) =>
  z
    .any()
    .refine((value) => Number.isInteger(value), {
      message: 'expected an integer',
    })
    .meta({ type: 'integer', description }) as unknown as z.ZodType<number>
