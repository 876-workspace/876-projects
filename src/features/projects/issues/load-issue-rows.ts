import 'server-only'

import type {
  Issue,
  IssueClaim,
  ListIssuesQuery,
} from '@876/projects/contracts'
import type { IssueListScope } from '@876/projects/list-views'

import type { ViewListParams } from '@/lib/client/list-views'
import { projects } from '@/lib/clients/projects'
import type { ListViewActor } from '@/lib/views/view-api'
import type { ClientResult } from '@/types/client'

/** One page of an Issue list. */
export type IssuePage = { data: Issue[]; has_more: boolean }

/** The list parameters that keep Issues inside one record. */
export function issueScopeQuery({
  team,
  ...scope
}: IssueListScope): ListIssuesQuery {
  return { ...scope, ...(team ? { teamId: team } : {}) }
}

/** One page of Issues for a view, with the agents working on them now. */
export async function loadIssueRows(
  orgId: string,
  actor: ListViewActor,
  params: ViewListParams,
  scope: IssueListScope
): Promise<ClientResult<IssuePage>> {
  const [page, live] = await Promise.all([
    projects.issues.list(orgId, {
      ...params,
      ...issueScopeQuery(scope),
      ...actor,
    }),
    // Without this read the rows only miss their agent line.
    projects.agentSessions.claims(orgId, { limit: 200 }).catch(() => null),
  ])
  if (page.error) return { data: null, error: page.error }
  const claims = new Map<string, IssueClaim[]>()
  for (const claim of live?.data?.claims ?? [])
    claims.set(claim.issueId, [...(claims.get(claim.issueId) ?? []), claim])
  return {
    data: {
      data: page.data.data.map((issue) =>
        claims.has(issue.id)
          ? { ...issue, claims: claims.get(issue.id) }
          : issue
      ),
      has_more: page.data.has_more,
    },
    error: null,
  }
}
