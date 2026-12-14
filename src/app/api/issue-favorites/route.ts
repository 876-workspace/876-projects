import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import {
  ISSUE_FAVORITES_KEY,
  issueFavoriteIdsSchema,
} from '@876/projects/preferences'
import { z } from 'zod'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { favoriteIssueReader } from '@/features/projects/issue-favorites.server'

export const runtime = 'nodejs'

const inputSchema = z.strictObject({
  issueId: z.string().trim().min(1).max(120),
  favorite: z.boolean(),
})

function reply<T>(data: T, status = 200) {
  return apiJson(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}

function fail(code: string, message: string, status: number) {
  return reply({ data: null, error: { code, message } }, status)
}

export async function PATCH(request: Request) {
  const auth = await requireApiAccess({
    module: 'issues',
    permission: 'issues.view',
  })
  if (auth.response) return auth.response
  const input = inputSchema.safeParse(await request.json().catch(() => null))
  if (!input.success)
    return fail('projects/invalid-request', 'Choose an Issue to update.', 400)
  const reader = await favoriteIssueReader()
  if (!reader)
    return fail(
      'projects/unauthorized',
      'Sign in again to update Favorites.',
      401
    )

  const { orgId, userId } = auth
  let { issueId, favorite } = input.data
  if (favorite) {
    const result = await reader.retrieve(orgId, issueId, {
      signal: request.signal,
    })
    if (!result.data) {
      const code = result.error?.code ?? 'projects/issue-not-found'
      return fail(
        code,
        'This Issue is not available to favorite.',
        projectsErrorStatus(code)
      )
    }
    if (result.data.archivedAt != null)
      return fail(
        'projects/issue-archived',
        'Restore the archived Issue before favoriting it.',
        409
      )
    issueId = result.data.id
  }

  for (let retry = 0; retry < 3; retry += 1) {
    // Re-read on each write attempt so a change on another device is not lost.
    const existing = await projects.preferences.retrieve(
      orgId,
      ISSUE_FAVORITES_KEY,
      { userId }
    )
    if (!existing.data) {
      const code = existing.error?.code ?? 'projects/preference-read-failed'
      return fail(
        code,
        'Favorites could not be read.',
        projectsErrorStatus(code)
      )
    }
    const parsed = issueFavoriteIdsSchema.safeParse(existing.data.value)
    if (!parsed.success)
      return fail(
        'projects/invalid-favorites',
        'Existing Favorites could not be read safely.',
        409
      )
    const ids = new Set(parsed.data)
    if (ids.has(issueId) === favorite)
      return reply({ data: { favorite }, error: null })
    if (favorite) ids.add(issueId)
    else ids.delete(issueId)
    const next = issueFavoriteIdsSchema.safeParse([...ids])
    if (!next.success)
      return fail(
        'projects/favorites-limit',
        'Remove a favorite before adding another (maximum 20).',
        409
      )
    const updated = await projects.preferences.set(
      orgId,
      ISSUE_FAVORITES_KEY,
      {
        value: next.data,
        scopeType: 'user',
        scopeId: userId,
        expectedRevision: existing.data.revision ?? 0,
      },
      { actorUserId: userId }
    )
    if (updated.data) return reply({ data: { favorite }, error: null })
    if (updated.error?.code !== 'projects/preference-revision-conflict') {
      const code = updated.error?.code ?? 'projects/preference-write-failed'
      return fail(
        code,
        'Favorites could not be saved.',
        projectsErrorStatus(code)
      )
    }
  }
  return fail(
    'projects/preference-revision-conflict',
    'Favorites changed on another device. Try again.',
    409
  )
}
