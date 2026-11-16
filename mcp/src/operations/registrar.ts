import type {
  CallToolResult,
  McpServer,
  RegisteredTool,
  ServerContext,
  ToolAnnotations,
} from '@modelcontextprotocol/server'
import { z } from 'zod'

import { OPERATION_CATALOG, type CatalogEntry } from './catalog.js'
import type { OperationRegistry } from './registry.js'
import type { Operation } from './types.js'

type ToolDefinition = {
  description?: string
  inputSchema?: unknown
  annotations?: ToolAnnotations
}

type RawHandler = (...args: unknown[]) => Promise<CallToolResult>

/** Names a hosted pack's tool gets in the registry when the catalog lacks it. */
const PACK_ID = 'hosted'

const camel = (value: string) =>
  value.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase())

/** `<noun>_<verb>` -> `<noun>.<verb>`; `<noun>s_list` -> `<noun>.list`. */
export function deriveOperationId(name: string): string {
  const cut = name.lastIndexOf('_')
  if (cut < 0) return `${name}.run`
  let noun = name.slice(0, cut)
  const verb = name.slice(cut + 1)
  if (verb === 'list') {
    if (noun.endsWith('ies')) noun = `${noun.slice(0, -3)}y`
    else if (noun.endsWith('sses')) noun = noun.slice(0, -2)
    else if (noun.endsWith('s')) noun = noun.slice(0, -1)
  }
  return `${noun}.${verb}`
}

function normalizeInputSchema(raw: unknown): z.ZodObject {
  if (raw instanceof z.ZodObject) return raw
  if (raw && typeof raw === 'object' && !(raw instanceof z.ZodType))
    return z.object(raw as z.ZodRawShape)
  return z.object({})
}

/**
 * The first required top-level string property a ref fills in: one of `id`,
 * `key`, `ref`, the resource name in camelCase, `<resourceCamel>Id` or `slug`.
 */
export function refParamFor(
  resource: string,
  schema: z.ZodObject
): string | undefined {
  const resourceCamel = camel(resource)
  const accepted = new Set([
    'id',
    'key',
    'ref',
    resourceCamel,
    `${resourceCamel}Id`,
    'slug',
  ])
  const json = z.toJSONSchema(schema, {
    io: 'input',
    unrepresentable: 'any',
  }) as {
    properties?: Record<string, { type?: unknown }>
    required?: string[]
  }
  const required = new Set(json.required ?? [])
  return Object.keys(json.properties ?? {}).find(
    (key) =>
      accepted.has(key) &&
      required.has(key) &&
      json.properties?.[key]?.type === 'string'
  )
}

function entryFor(
  name: string,
  annotations: ToolAnnotations | undefined
): { entry: CatalogEntry; pack: boolean } {
  const known = OPERATION_CATALOG[name]
  if (known) return { entry: known, pack: false }
  const readOnly = annotations?.readOnlyHint === true
  console.error(
    `876 operation registry: "${name}" is not in the catalog; registered as a hosted pack operation.`
  )
  return {
    entry: {
      id: deriveOperationId(name),
      route: readOnly ? 'read' : 'write',
      effect: readOnly
        ? 'read'
        : annotations?.destructiveHint === true
          ? 'destructive'
          : 'write',
    },
    pack: true,
  }
}

const stubTool = (): RegisteredTool =>
  ({
    enabled: true,
    enable() {},
    disable() {},
    update() {},
    remove() {},
  }) as unknown as RegisteredTool

/**
 * A server stand-in that captures every `registerTool` call as an Operation.
 * It sits inside the wrapper chain, so each captured handler is the fully
 * wrapped handler. With a `tee`, registrations are also forwarded to the real
 * server so legacy tools keep working (Phase 3a deletes the tee).
 */
export function createOperationRegistrar(options: {
  registry: OperationRegistry
  tee?: McpServer
}): McpServer {
  const { registry, tee } = options

  const registerTool = (
    name: string,
    definition: ToolDefinition,
    handler: RawHandler
  ): RegisteredTool => {
    const { entry, pack } = entryFor(name, definition.annotations)
    const dot = entry.id.indexOf('.')
    const resource =
      entry.route === 'workflow' ? 'workflow' : entry.id.slice(0, dot)
    const action =
      entry.route === 'workflow' ? entry.id : entry.id.slice(dot + 1)
    const inputSchema = normalizeInputSchema(definition.inputSchema)
    const hasInput = definition.inputSchema !== undefined
    const refParam = entry.refParam ?? refParamFor(resource, inputSchema)
    const operation: Operation = {
      id: entry.id,
      resource,
      action,
      route: entry.route,
      effect: entry.effect,
      ...(entry.cli ? { cli: entry.cli } : {}),
      registeredName: name,
      description: definition.description ?? '',
      inputSchema,
      ...(definition.annotations
        ? { annotations: definition.annotations }
        : {}),
      ...(refParam ? { refParam } : {}),
      // The SDK calls a schema-less handler with the context alone.
      handler: (args: unknown, extra: ServerContext) =>
        hasInput ? handler(args, extra) : handler(extra),
      ...(pack ? { pack: PACK_ID } : {}),
    }
    registry.add(operation)
    return tee
      ? (tee.registerTool as unknown as (...a: unknown[]) => RegisteredTool)(
          name,
          definition,
          handler
        )
      : stubTool()
  }

  return new Proxy({} as McpServer, {
    get(_target, property) {
      if (property === 'registerTool') return registerTool
      if (!tee)
        throw new Error(
          `The operation registrar has no server; "${String(property)}" is unavailable.`
        )
      const value = Reflect.get(tee, property, tee) as unknown
      return typeof value === 'function'
        ? (value as (...a: unknown[]) => unknown).bind(tee)
        : value
    },
  })
}
