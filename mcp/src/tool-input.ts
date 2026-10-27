import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'

import { toolError } from './format.js'
import { coercedFields, deferredInputError, lenientSchema } from './lenient.js'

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
        return register(
          name,
          {
            ...definition,
            inputSchema: lenientSchema(schema, { deferErrors: true }),
          },
          async (...args: unknown[]) => {
            const message = deferredInputError(args[0])
            if (message)
              return toolError('validation/invalid-arguments', message)
            const fields = coercedFields(args[0])
            const result = await handler(...args)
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
