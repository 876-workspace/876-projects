import { appendFile } from 'node:fs/promises'

import type { McpServer } from '@modelcontextprotocol/server'

import { getRequestSession, harnessKey } from './agent-session-tools.js'
import { callerExecutionId } from './authorization.js'
import type { Config } from './config.js'
import { wasInputCoerced } from './lenient.js'

/**
 * Opt-in tool-call measurement log. When this env var names a file, the
 * server appends one JSON line per tool call. Unset means no logging and no
 * behavior change.
 */
export const CALL_LOG_ENV = 'PROJECTS_MCP_CALL_LOG'

/** Logged error messages are truncated to keep the log free of oversized bodies. */
export const MAX_LOGGED_ERROR_MESSAGE_LENGTH = 300

export type ToolCallLogEntry = {
  ts: string
  clientName?: string
  clientVersion?: string
  harness?: string
  sessionId?: string
  executionId?: string
  tool: string
  argKeys: string[]
  coerced: boolean
  ok: boolean
  errorCode?: string
  errorParam?: string
  errorMessage?: string
  durationMs: number
}

type LoggableError = {
  code?: unknown
  param?: unknown
  message?: unknown
}

type LoggableResult = {
  isError?: boolean
  structuredContent?: { error?: LoggableError }
}

/**
 * Serialized, best-effort writer. Every append is queued so concurrent tool
 * calls never interleave lines, and every failure is swallowed so logging
 * can never fail a tool call.
 */
export function createCallLogAppender(
  logPath: string
): {
  append: (entry: ToolCallLogEntry) => void
  flush: () => Promise<void>
} {
  let queue: Promise<void> = Promise.resolve()
  let warned = false
  const append = (entry: ToolCallLogEntry): void => {
    queue = queue.then(async () => {
      try {
        await appendFile(logPath, `${JSON.stringify(entry)}\n`, 'utf8')
      } catch {
        if (!warned) {
          warned = true
          console.error(
            `876 Projects MCP: tool call log write failed for ${logPath}`
          )
        }
      }
    })
  }
  return { append, flush: () => queue }
}

function argumentKeys(
  definition: { inputSchema?: unknown },
  args: unknown[]
): string[] {
  // Without an input schema the SDK invokes handlers with the request
  // context, not tool arguments; its keys are transport internals.
  if (definition.inputSchema === undefined) return []
  const input = args[0]
  if (!input || typeof input !== 'object' || Array.isArray(input)) return []
  return Object.keys(input as Record<string, unknown>)
}

function errorMessageOf(
  result: LoggableResult | undefined,
  thrown: unknown
): string | undefined {
  if (thrown !== undefined) {
    return thrown instanceof Error ? thrown.message : String(thrown)
  }
  const message = result?.structuredContent?.error?.message
  return typeof message === 'string' ? message : undefined
}

function buildEntry(
  tool: string,
  definition: { inputSchema?: unknown },
  args: unknown[],
  result: LoggableResult | undefined,
  thrown: unknown,
  startedAt: number,
  clientInfo: { name: string; version: string } | undefined,
  config: Config
): ToolCallLogEntry {
  const error = result?.isError ? result.structuredContent?.error : undefined
  const errorCode =
    thrown !== undefined
      ? 'internal/tool-error'
      : typeof error?.code === 'string'
        ? error.code
        : undefined
  const errorParam =
    thrown === undefined && typeof error?.param === 'string'
      ? error.param
      : undefined
  const errorMessage = errorMessageOf(result, thrown)
  const sessionId = getRequestSession()
  const executionId = config.principal?.grant.executionId ?? callerExecutionId()
  return {
    ts: new Date(startedAt).toISOString(),
    ...(clientInfo?.name ? { clientName: clientInfo.name } : {}),
    ...(clientInfo?.version ? { clientVersion: clientInfo.version } : {}),
    ...(clientInfo?.name ? { harness: harnessKey(clientInfo.name) } : {}),
    ...(sessionId ? { sessionId } : {}),
    ...(executionId ? { executionId } : {}),
    tool,
    argKeys: argumentKeys(definition, args),
    coerced:
      definition.inputSchema !== undefined && wasInputCoerced(args[0]),
    ok: thrown === undefined && result?.isError !== true,
    ...(errorCode ? { errorCode } : {}),
    ...(errorParam ? { errorParam } : {}),
    ...(errorMessage !== undefined
      ? { errorMessage: errorMessage.slice(0, MAX_LOGGED_ERROR_MESSAGE_LENGTH) }
      : {}),
    durationMs: Date.now() - startedAt,
  }
}

/**
 * Wraps `registerTool` so every tool registered through this server is
 * covered by a single handler wrapper, without per-tool changes. Returns
 * the server unchanged when the call log is not configured.
 */
export function withCallLogging(
  server: McpServer,
  config: Config,
  clientInfo: () => { name: string; version: string } | undefined,
  logPath: string | undefined = process.env[CALL_LOG_ENV]?.trim() || undefined
): McpServer {
  if (!logPath) return server
  const appender = createCallLogAppender(logPath)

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
        handler: (...args: unknown[]) => unknown
      ) => {
        const wrapped = async (...args: unknown[]): Promise<unknown> => {
          const startedAt = Date.now()
          let result: LoggableResult | undefined
          let thrown: unknown
          try {
            result = (await handler(...args)) as LoggableResult | undefined
            return result
          } catch (error) {
            thrown = error
            throw error
          } finally {
            appender.append(
              buildEntry(
                name,
                definition,
                args,
                result,
                thrown,
                startedAt,
                clientInfo(),
                config
              )
            )
          }
        }
        return register(name, definition, wrapped)
      }
    },
  })
}
