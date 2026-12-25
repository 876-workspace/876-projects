import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'

import { toolError } from './format.js'
import {
  REFERENCE_NAMES,
  coercedFields,
  deferredInputError,
  lenientSchema,
} from './lenient.js'

export { REFERENCE_NAMES }

export type CoercionEvent = { tool: string; fields: string[] }
type Listener = (event: CoercionEvent) => void
const listeners = new Set<Listener>()

/** Observe every call whose arguments were coerced; returns an unsubscribe. */
export function onCoercion(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

type ToolResult = { isError?: boolean; structuredContent?: unknown }

const isSchema = (value: unknown): value is z.ZodType =>
  value instanceof z.ZodType

/** Earlier names still accepted for the published one. */
const ACCEPTED_EARLIER = new Set(['projectId', 'typeKey'])

/** A published input and the name its handler reads. */
export type ReferenceField = { published: string; internal: string }
const REFERENCES = new WeakMap<object, readonly ReferenceField[]>()
/** The inputs of a published schema whose names differ from the handler's. */
export const referenceFields = (schema: unknown): readonly ReferenceField[] =>
  schema && typeof schema === 'object' ? (REFERENCES.get(schema) ?? []) : []

const describeReference = (field: z.ZodType, internal: string) =>
  internal.endsWith('Id') || internal.endsWith('Key')
    ? field.describe(
        `${(field.description ?? '').replace(/\s*$/, '')} Takes a key, slug or id.`.trim()
      )
    : field

/** The schema with each reference under its published name. */
function publishReferences(schema: z.ZodType): {
  schema: z.ZodType
  fields: ReferenceField[]
} {
  if (!(schema instanceof z.ZodObject)) return { schema, fields: [] }
  const shape: Record<string, z.ZodType> = { ...schema.shape }
  const fields: ReferenceField[] = []
  for (const [internal, published] of Object.entries(REFERENCE_NAMES)) {
    if (!(internal in shape) || published in shape) continue
    shape[published] = describeReference(shape[internal]!, internal)
    delete shape[internal]
    fields.push({ published, internal })
  }
  if (!fields.length) return { schema, fields }
  const catchall = schema._zod.def.catchall
  const next =
    catchall?._zod.def.type === 'never'
      ? z.strictObject(shape)
      : catchall
        ? z.object(shape).catchall(catchall)
        : z.object(shape)
  return {
    schema: schema.description ? next.describe(schema.description) : next,
    fields,
  }
}

/** The handler's names for the published ones. */
const toInternal = (
  value: unknown,
  fields: readonly ReferenceField[]
): unknown => {
  if (!fields.length || !value || typeof value !== 'object') return value
  const result = { ...(value as Record<string, unknown>) }
  for (const { published, internal } of fields)
    if (published in result) {
      result[internal] = result[published]
      delete result[published]
    }
  return result
}

/**
 * Single registration-layer wrapper: every tool's input is coerced before
 * schema validation, failures become actionable tool errors, and coerced
 * field names are reported as `coerced` in structuredContent.
 */
export function withForgivingInput(server: McpServer): McpServer {
  return new Proxy(server, {
    get(target, property, receiver) {
      if (property !== 'registerTool')
        return Reflect.get(target, property, receiver)
      const register = target.registerTool.bind(target) as (
        ...args: unknown[]
      ) => unknown
      return (
        name: string,
        definition: { inputSchema?: unknown },
        handler: (...args: unknown[]) => Promise<ToolResult> | ToolResult
      ) => {
        const raw = definition.inputSchema
        const schema = isSchema(raw)
          ? raw
          : raw && typeof raw === 'object'
            ? z.object(raw as z.ZodRawShape)
            : undefined
        if (!schema || typeof handler !== 'function')
          return register(name, definition, handler)
        const published = publishReferences(schema)
        const inputSchema = lenientSchema(published.schema, {
          deferErrors: true,
          earlierNames: Object.fromEntries(
            published.fields
              .filter((field) => ACCEPTED_EARLIER.has(field.internal))
              .map((field) => [field.internal, field.published])
          ),
        })
        REFERENCES.set(inputSchema, published.fields)
        return register(
          name,
          { ...definition, inputSchema },
          async (...args: unknown[]) => {
            const message = deferredInputError(args[0])
            if (message)
              return toolError('validation/invalid-arguments', message)
            const fields = coercedFields(args[0])
            const result = await handler(
              toInternal(args[0], published.fields),
              ...args.slice(1)
            )
            if (!fields.length) return result
            console.error(
              JSON.stringify({
                event: 'mcp_input_coercion',
                tool: name,
                fields,
              })
            )
            for (const listener of listeners) {
              try {
                listener({ tool: name, fields })
              } catch {
                // A logging hook must never fail the call.
              }
            }
            if (!result || result.isError) return result
            return {
              ...result,
              structuredContent: {
                ...(result.structuredContent as object | undefined),
                coerced: fields,
              },
            }
          }
        )
      }
    },
  })
}
