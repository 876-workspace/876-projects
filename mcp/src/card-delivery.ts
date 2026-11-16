import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { AgentFeatures } from '@876/projects/agent-configuration'
import { cardText, type GuidanceDeliveryTrigger } from '@876/projects/guidance'
import { getCurrentSession } from './agent-session-tools.js'
import type { Config } from './config.js'

type ToolResult = {
  isError?: boolean
  content?: { type: string; text?: string }[]
  structuredContent?: Record<string, unknown>
}

export function triggerFor(
  name: string,
  args: unknown,
  result: ToolResult
): { trigger: GuidanceDeliveryTrigger; issueId?: string } | null {
  const input = (args ?? {}) as { role?: string }
  const issue = (result.structuredContent?.issue ?? {}) as { id?: string }
  if (name === 'issue.create') {
    const { goalId, parentIssue } = (args ?? {}) as Record<string, unknown>
    // Only ungrouped issues count toward the planning suggestion.
    return {
      trigger: 'issue-created',
      ...(issue.id && !goalId && !parentIssue ? { issueId: issue.id } : {}),
    }
  }
  if (name === 'issue_comment.create') return { trigger: 'issue-commented' }
  if (name === 'session.start' && input.role === 'orchestrator')
    return { trigger: 'session-started-orchestrator' }
  if (name === 'session.end') return { trigger: 'session-ended' }
  if (name === 'delegate.start') return { trigger: 'delegation-started' }
  return null
}

/**
 * Attach at most one guidance card to a successful triggering result. The
 * server claims delivery atomically per session and card digest, so a card
 * reaches a session once even across processes. Failures never affect the tool.
 */
export function withCardDelivery(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config,
  getFeatures: () => AgentFeatures
): McpServer {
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
        if (
          ![
            'issue.create',
            'issue_comment.create',
            'session.start',
            'session.end',
            'delegate.start',
          ].includes(name) ||
          typeof handler !== 'function'
        )
          return register(name, definition, handler)
        return register(name, definition, async (...args: unknown[]) => {
          const result = await handler(...args)
          if (!result || result.isError) return result
          try {
            const trigger = triggerFor(name, args[0], result)
            const sessionId =
              (result.structuredContent?.sessionId as string | undefined) ??
              getCurrentSession() ??
              config.principal?.grant.executionId
            if (!trigger || !sessionId) return result
            const delivered = await client.guidance.deliver(
              config.organizationId,
              { sessionId, features: getFeatures(), ...trigger },
              { signal: AbortSignal.timeout(2000) }
            )
            const card = delivered.error ? null : delivered.data.card
            if (!card) return result
            return {
              ...result,
              content: [
                ...(result.content ?? []),
                { type: 'text', text: `Guidance: ${cardText(card)}` },
              ],
              structuredContent: {
                ...result.structuredContent,
                guidance: card,
              },
            }
          } catch {
            return result
          }
        })
      }
    },
  })
}
