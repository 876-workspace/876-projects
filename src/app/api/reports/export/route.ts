import 'server-only'

import {
  parseReportQuery,
  projectsReportRegistry,
  reportQueryFromSearchParams,
} from '@876/projects/reports'
import { apiJson } from '@876/projects/shared/core/api'

import {
  csvDownload,
  searchParamsOf,
  serviceFailure,
} from '@/app/api/_lib/reporting-api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

export const runtime = 'nodejs'

/** The CSV of every row a report query matches. */
export async function GET(request: Request) {
  const query = reportQueryFromSearchParams(searchParamsOf(request))
  const definition = query ? projectsReportRegistry.get(query.key) : undefined
  const auth = await requireApiAccess({
    module: [...new Set(['reports', ...(definition?.requires.modules ?? [])])],
    permission: definition?.permission ?? 'projects.view',
  })
  if (auth.response) return auth.response
  if (!query || !definition || parseReportQuery(definition, query).error)
    return apiJson({ error: 'Enter a valid report query.' }, { status: 422 })
  // A user scope may only name the signed-in user.
  if (query.scope.type === 'user' && query.scope.id !== auth.userId)
    return apiJson({ error: 'Forbidden.' }, { status: 403 })

  const actorMembershipId = await resolveTeamActorMembershipId(
    auth.orgId,
    auth.userId
  )
  if (!actorMembershipId)
    return apiJson(
      { error: 'Your organization Membership could not be verified.' },
      { status: 503 }
    )

  const csv = await projects.reports.export(auth.orgId, query, {
    actorMembershipId,
  })
  if (csv.error || csv.data === null)
    return serviceFailure(csv.error, 'The report could not be exported.')
  return csvDownload(csv.data, `${definition.key}.csv`)
}
