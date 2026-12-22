import type { McpServer } from '@modelcontextprotocol/server'
import { toolError } from './format.js'

type Parser = {
  safeParse(value: unknown): {
    success: boolean
    data?: unknown
    error?: { issues: readonly { path: readonly PropertyKey[] }[] }
  }
}
type ToolResult = { isError?: boolean; structuredContent?: unknown }

const isParser = (value: unknown): value is Parser =>
  typeof (value as Parser | undefined)?.safeParse === 'function'

const MAX_REPORTED_PATHS = 10

/** The fields that failed, by path only: values may hold private content. */
function failingPaths(
  issues: readonly { path: readonly PropertyKey[] }[]
): string {
  const paths = [
    ...new Set(
      issues.map((issue) => issue.path.map(String).join('.') || '(root)')
    ),
  ]
  const more = paths.length - MAX_REPORTED_PATHS
  return `${paths.slice(0, MAX_REPORTED_PATHS).join(', ')}${more > 0 ? ` and ${more} more` : ''}`
}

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
          if (parsed.success)
            return { ...result, structuredContent: parsed.data }
          const message = `The tool returned a response that did not match its declared schema. Failing fields: ${failingPaths(parsed.error?.issues ?? [])}.`
          console.error(`876 Projects MCP ${name}: ${message}`)
          return toolError('projects/invalid-tool-output', message)
        })
      }
    },
  })
}
