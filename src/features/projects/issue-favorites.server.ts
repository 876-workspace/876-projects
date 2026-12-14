import 'server-only'

import { cache } from 'react'
import { createProjectsSessionClient } from '@876/projects/session'
import {
  ISSUE_FAVORITES_KEY,
  issueFavoriteIdsSchema,
} from '@876/projects/preferences'
import { projectsApiUrl } from '@/lib/configuration'
import { getAuthSession, isSignedSession } from '@/lib/auth/session'
import { projects } from '@/lib/clients/projects'

export const favoriteIssueReader = cache(async () => {
  const session = await getAuthSession()
  if (!isSignedSession(session) || !session.accessToken) return null
  return createProjectsSessionClient({
    baseUrl: projectsApiUrl(),
    accessToken: session.accessToken,
  }).issues
})

export const readFavoriteIssueIds = cache(
  async (orgId: string, userId: string) => {
    const result = await projects.preferences.retrieve(
      orgId,
      ISSUE_FAVORITES_KEY,
      { userId }
    )
    if (!result.data) return { data: null, error: result.error }
    const ids = issueFavoriteIdsSchema.safeParse(result.data.value)
    return {
      data: {
        ids: ids.success ? [...new Set(ids.data)] : [],
        revision: result.data.revision ?? 0,
      },
      error: null,
    }
  }
)

export async function visibleFavoriteIssues(orgId: string, userId: string) {
  const reader = await favoriteIssueReader()
  if (!reader) return []
  const saved = await readFavoriteIssueIds(orgId, userId)
  if (!saved.data) return []
  const visible: Array<{ id: string; title: string; identifier: string }> = []
  const ids = saved.data.ids
  // Each read goes through the Issue API with the viewer's own credentials.
  // Do not store titles in preferences or reuse a previous result across users.
  for (let cursor = 0; cursor < ids.length; cursor += 5) {
    const batch = await Promise.all(
      ids
        .slice(cursor, cursor + 5)
        .map((id) => reader.retrieve(orgId, id).catch(() => null))
    )
    for (const result of batch) {
      const issue = result?.data
      if (issue && issue.archivedAt == null) {
        visible.push({
          id: issue.id,
          title: issue.title,
          identifier: issue.identifier,
        })
      }
    }
  }
  return visible
}
