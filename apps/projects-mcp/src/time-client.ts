import { create876TimeOperatorClient } from '@876/time/operator'

import type { Config } from './config'
import { serviceCredential } from './service-credential'

/**
 * The Time operator client, or null when Time is not configured.
 *
 * Time is opt-in: without an explicit `TIME_API_URL` the MCP server skips
 * time features instead of misrouting to a localhost default. Calls
 * authenticate with the same `API_876_SECRET_KEY` service credential as the
 * Projects client, exchanged for Time-audience service tokens.
 */
export function getTimeOperatorClient(config: Config) {
  const baseUrl = process.env.TIME_API_URL?.trim()
  if (!baseUrl) return null
  const actorUserId = config.defaultUserId ?? 'mcp'
  return create876TimeOperatorClient({
    baseUrl,
    credential: serviceCredential(config.secretKey),
    actorUserId,
  })
}

export function toTimeContext(projectId?: string, issueId?: string) {
  if (!projectId && !issueId) return {}
  if (issueId && projectId)
    return {
      contextService: 'projects',
      contextResource: 'work-item',
      contextId: issueId,
      parentContextResource: 'project',
      parentContextId: projectId,
    } as const
  if (issueId)
    return {
      contextService: 'projects',
      contextResource: 'work-item',
      contextId: issueId,
    } as const
  return {
    contextService: 'projects',
    contextResource: 'project',
    contextId: projectId as string,
    parentContextResource: 'project',
    parentContextId: projectId as string,
  } as const
}

export function unixToDateOnly(value: number): string {
  return new Date(value * 1000).toISOString().slice(0, 10)
}
