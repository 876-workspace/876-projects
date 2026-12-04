import type { NextIssuesQuery } from '@876/projects/contracts'

import { projects } from '@/lib/clients/projects'
import type { NextIssuesState } from './components/next-issues-tile'

const FAILED = 'Suggestions could not be loaded'

/** Loads next Issue suggestions and never throws: a failure becomes tile state. */
export async function loadNextIssues(
  organizationId: string,
  query: NextIssuesQuery
): Promise<NextIssuesState> {
  try {
    const result = await projects.suggestions.nextIssues(organizationId, query)
    if (result.error?.code === 'projects/forbidden')
      return {
        status: 'unavailable',
        reason: 'Suggestions are not available to you.',
      }
    if (result.error)
      return { status: 'error', message: result.error.message || FAILED }
    return {
      status: 'ok',
      suggestions: result.data.data,
      cycles: result.data.cycles,
    }
  } catch {
    return { status: 'error', message: FAILED }
  }
}
