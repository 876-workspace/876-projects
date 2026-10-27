import type { McpServer } from '@modelcontextprotocol/server'
import { toolError } from './format.js'

type Parser = {
  safeParse(value: unknown): { success: boolean; data?: unknown }
}
type ToolResult = { isError?: boolean; structuredContent?: unknown }

const isParser = (value: unknown): value is Parser =>
  typeof (value as Parser | undefined)?.safeParse === 'function'

/**
 * Strip structured results to the advertised output schema. Clients reject
 * unknown fields, so a newer API field would otherwise turn a completed write
 * into a reported failure, and agents retry it into duplicates.
 */
export function withConformingOutput(server: McpServer): McpServer {
  return new Proxy(server, {
    get(target, property, receiver) {
      if (property !== 'registerTool')
        return Reflect.get(target, property, receiver)
      const register = target.registerTool.bind(target) as (
        ...args: unknown[]
      ) => unknown
      return (
        name: string,
        definition: { outputSchema?: unknown },
        handler: (...args: unknown[]) => Promise<ToolResult> | ToolResult
      ) => {
        const schema = definition.outputSchema
        if (!isParser(schema) || typeof handler !== 'function')
          return register(name, definition, handler)
        return register(name, definition, async (...args: unknown[]) => {
          const result = await handler(...args)
          if (!result || result.isError || result.structuredContent == null)
            return result
          const parsed = schema.safeParse(result.structuredContent)
          return parsed.success
            ? { ...result, structuredContent: parsed.data }
            : toolError(
                'projects/invalid-tool-output',
                'The tool returned a response that did not match its declared schema.'
              )
        })
      }
    },
  })
}
