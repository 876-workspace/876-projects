import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  MAX_DISPLAYED_NOTICES,
  formatNoticeBlock,
  type ExecutionNotice,
} from '@876/projects/notices'
import type { Config } from './config.js'
import { resolveCallerExecutionId } from './delegate-tools.js'

export const NOTICE_CHECK_INTERVAL_MS = 15_000
export const NOTICE_FETCH_TIMEOUT_MS = 1_500

export function shouldForceNoticeCheck(toolName: string): boolean {
  return (
    toolName.startsWith('delegat') ||
    toolName === 'orchestration_status' ||
    toolName.startsWith('session')
  )
}

export type ToolResult = {
  isError?: boolean
  content?: { type: string; text?: string }[]
  structuredContent?: Record<string, unknown>
  _meta?: Record<string, unknown>
}

export interface NoticeAppenderOptions {
  now?: () => number
  executionId?: () => string | undefined
  fetchTimeoutMs?: number
  checkIntervalMs?: number
}

export function createNoticeAppender(
  client: ProjectsOperatorClient,
  config: Config,
  options: NoticeAppenderOptions = {}
) {
  const now = options.now ?? Date.now
  const resolveExecutionId =
    options.executionId ?? (() => resolveCallerExecutionId(config) ?? undefined)
  const fetchTimeoutMs = options.fetchTimeoutMs ?? NOTICE_FETCH_TIMEOUT_MS
  const checkIntervalMs = options.checkIntervalMs ?? NOTICE_CHECK_INTERVAL_MS

  let lastCheck = Number.NEGATIVE_INFINITY
  let inFlight: Promise<ExecutionNotice[]> | null = null

  async function fetchAndMark(executionId: string): Promise<ExecutionNotice[]> {
    try {
      const response = await client.delivery.executions.notices.list(
        config.organizationId,
        executionId,
        {
          unseen: true,
          limit: 20,
          signal: AbortSignal.timeout(fetchTimeoutMs),
        }
      )
      if (response.error || !response.data?.data) {
        return []
      }
      const notices = response.data.data
      if (notices.length > 0) {
        // Only the notices shown are delivered; the rest stay unseen and are
        // listed by delegation_status or the next result.
        const ids = notices.slice(0, MAX_DISPLAYED_NOTICES).map((n) => n.id)
        try {
          await client.delivery.executions.notices.seen(
            config.organizationId,
            executionId,
            { ids },
            { signal: AbortSignal.timeout(fetchTimeoutMs) }
          )
        } catch {
          // Fail open: seen marking error never fails tool result
        }
      }
      return notices
    } catch {
      // Fail open: notice fetch error never fails tool result
      return []
    }
  }

  return {
    async decorate(toolName: string, result: ToolResult): Promise<ToolResult> {
      if (!result || typeof result !== 'object') return result

      const executionId = resolveExecutionId()
      if (!executionId) {
        return result
      }

      const force = shouldForceNoticeCheck(toolName)
      if (!force && now() - lastCheck < checkIntervalMs) {
        return result
      }
      lastCheck = now()

      let notices: ExecutionNotice[] = []
      try {
        const run = (inFlight ??= fetchAndMark(executionId).finally(() => {
          inFlight = null
        }))
        notices = await run
      } catch {
        notices = []
      }

      if (notices.length === 0) {
        return result
      }

      const block = formatNoticeBlock(notices, now())
      if (!block) {
        return result
      }

      return {
        ...result,
        content: [...(result.content ?? []), { type: 'text', text: block }],
      }
    },
  }
}

export function withNoticeAppender(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config,
  options?: NoticeAppenderOptions
): McpServer {
  const appender = createNoticeAppender(client, config, options)
  return new Proxy(server, {
    get(target, property, receiver) {
      if (property !== 'registerTool')
        return Reflect.get(target, property, receiver)
      const register = target.registerTool.bind(target) as (
        ...args: unknown[]
      ) => unknown
      return (
        name: string,
        definition: unknown,
        handler: (...args: unknown[]) => Promise<ToolResult> | ToolResult
      ) => {
        if (typeof handler !== 'function')
          return register(name, definition, handler)
        return register(name, definition, async (...args: unknown[]) => {
          const result = await handler(...args)
          if (!result || typeof result !== 'object') return result
          try {
            return await appender.decorate(name, result)
          } catch {
            return result
          }
        })
      }
    },
  })
}
