import { create876TimeOperatorClient } from '@876/time/operator'

import type { Config } from './config'

export function getTimeOperatorClient(config: Config) {
  const baseUrl = process.env.TIME_API_URL?.trim() || 'http://localhost:4050'
  const internalKey = process.env.TIME_INTERNAL_KEY?.trim()
  if (!internalKey) return null
  const actorUserId = config.defaultUserId ?? 'mcp'
  return create876TimeOperatorClient({ baseUrl, internalKey, actorUserId })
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
