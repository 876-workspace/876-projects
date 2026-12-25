import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'

import { projects } from '@/lib/clients/projects'
import {
  authorizeListView,
  badViewRequest,
  readIssueScope,
  readListScope,
  readViewListParams,
  viewFailure,
} from '@/lib/views/view-api'

/** The lists whose records step to the one before and after. */
const STEPPABLE = [
  'projects.issues',
  'projects.projects',
  'projects.goals',
  'projects.runs',
]

/**
 * The records before and after `anchor` in the list it was opened from. Each is
 * named as its page's address names it; `null` when the list has none, or no
 * longer holds the record.
 */
export async function GET(request: Request) {
  const search = new URL(request.url).searchParams
  const access = await authorizeListView(
    search.get('resource'),
    search.get('project')
  )
  if (access.response) return access.response
  if (!STEPPABLE.includes(access.resource))
    return badViewRequest('This list has no previous and next.')
  const anchor = search.get('anchor')?.trim()
  if (!anchor) return badViewRequest('Name the record to step from.')
  const params = readViewListParams(search, access.resource)
  if (params.error !== undefined) return badViewRequest(params.error)
  const { view, filter, sort, q } = params

  if (access.resource === 'projects.issues') {
    const { project, team, goalId, cycleId, label } = readIssueScope(search)
    const result = await projects.issues.neighbours(access.orgId, anchor, {
      view,
      filter,
      sort,
      q,
      project,
      teamId: team,
      goalId,
      cycleId,
      label,
      ...access.actor,
    })
    if (result.error) return viewFailure(result.error)
    return apiJson({
      data: {
        previous: result.data.previous?.identifier ?? null,
        next: result.data.next?.identifier ?? null,
      },
    })
  }

  const result = await projects.listViews.neighbours(
    access.orgId,
    access.resource,
    anchor,
    { view, filter, sort, q, scope: readListScope(search) },
    access.actor
  )
  if (result.error) return viewFailure(result.error)
  return apiJson({
    data: { previous: result.data.previousId, next: result.data.nextId },
  })
}
