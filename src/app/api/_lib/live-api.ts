/** What the browser routes of the live records share. */
import { apiJson } from '@876/projects/shared/core/api'

import { projectsErrorStatus } from './error-status.js'
import { searchParamsOf, serviceFailure } from './reporting-api.js'

const REPEATED = ['expand[]', 'state[]']

/** The query under the names of the API, with every value of a repeated one. */
export function liveQueryOf(request: Request) {
  const params = new URL(request.url).searchParams
  const query: Record<string, string | string[]> = searchParamsOf(request)
  for (const name of REPEATED)
    if (params.has(name)) query[name] = params.getAll(name)
  return query
}

export function invalidLiveQuery() {
  return apiJson({ error: 'Enter valid live view filters.' }, { status: 422 })
}

export function liveAnswer(
  result: {
    data: unknown
    error: { code: string; message: string } | null
  },
  fallbackMessage: string
) {
  const { data, error } = result
  // The browser reads the list again when its cursor is too old, so it needs
  // the code.
  if (error?.code === 'live/cursor-expired')
    return Response.json(
      { error: error.message, code: error.code },
      { status: projectsErrorStatus(error.code) }
    )
  if (error) return serviceFailure(error, fallbackMessage)
  return Response.json(
    { data, error: null },
    { headers: { 'cache-control': 'private, no-store' } }
  )
}
