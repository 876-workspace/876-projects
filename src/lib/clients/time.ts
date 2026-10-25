import 'server-only'

import { getHostServices } from './host.js'
import { redirect } from 'next/navigation'

import { getAuthSession, isSignedSession } from '@/lib/auth/session'

export const TIME_CONTEXT_SERVICE = 'projects'
export const TIME_PROJECT_RESOURCE = 'project'
export const TIME_WORK_ITEM_RESOURCE = 'work-item'

export type TimeContext = {
  contextService: typeof TIME_CONTEXT_SERVICE
  contextResource: typeof TIME_PROJECT_RESOURCE | typeof TIME_WORK_ITEM_RESOURCE
  contextId: string
  parentContextResource?: typeof TIME_PROJECT_RESOURCE
  parentContextId?: string
}

export function toTimeContext(
  projectId: string,
  issueId?: string | null
): TimeContext {
  if (issueId && issueId.trim().length > 0)
    return {
      contextService: TIME_CONTEXT_SERVICE,
      contextResource: TIME_WORK_ITEM_RESOURCE,
      contextId: issueId,
      parentContextResource: TIME_PROJECT_RESOURCE,
      parentContextId: projectId,
    }
  return {
    contextService: TIME_CONTEXT_SERVICE,
    contextResource: TIME_PROJECT_RESOURCE,
    contextId: projectId,
    parentContextResource: TIME_PROJECT_RESOURCE,
    parentContextId: projectId,
  }
}

export function unixSecondsToDateOnly(value: number): string {
  return new Date(value * 1000).toISOString().slice(0, 10)
}

export function timePeriodToDateRange(period: { from: number; to: number }): {
  from: string
  to: string
} {
  return {
    from: unixSecondsToDateOnly(period.from),
    to: unixSecondsToDateOnly(period.to),
  }
}

export function createTimeSessionClient(
  accessToken?: string,
  requestId?: string
) {
  return getHostServices({ accessToken, requestId }).time
}

export async function getTimeClient() {
  const session = await getAuthSession()
  if (!isSignedSession(session) || !session.accessToken) redirect('/login')
  return createTimeSessionClient(session.accessToken)
}
