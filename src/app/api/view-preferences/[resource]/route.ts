import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import {
  MAX_PINNED_VIEWS,
  VIEW_PREFERENCES_KEY,
  viewPreferenceMapSchema,
} from '@876/projects/preferences'
import { getProjectsApiContext } from '@/lib/auth/api-context'
import { projects } from '@/lib/clients/projects'
import { readPersonalViews } from '@/lib/personalization/view-preference-store'
import {
  getNamedViewPreference,
  resourceKeySchema,
  viewRefSchema,
} from '@/lib/personalization/views'

type Context = { params: Promise<{ resource: string }> }
const clearDefault = z.strictObject({
  operation: z.literal('clear-default'),
  /** Clears the default only while it is still this view. */
  viewRef: viewRefSchema.optional(),
})
const reorderPins = z.strictObject({
  operation: z.literal('reorder-pins'),
  viewRefs: z.array(viewRefSchema).max(MAX_PINNED_VIEWS),
})
const withRef = z.strictObject({
  operation: z.enum(['set-default', 'favorite', 'unfavorite', 'pin', 'unpin']),
  viewRef: viewRefSchema,
})
const mutationSchema = z.union([withRef, clearDefault, reorderPins])

/** Pins in the new order; a pin the sender had not seen yet stays, last. */
function reorderPinned(
  pinned: readonly string[] = [],
  order: readonly string[]
): string[] {
  const kept = order.filter((ref) => pinned.includes(ref))
  return [...new Set([...kept, ...pinned])]
}

async function scope(context: Context) {
  const auth = await getProjectsApiContext()
  if (!auth)
    return { response: apiJson({ error: 'Unauthorized.' }, { status: 401 }) }
  const resource = resourceKeySchema.safeParse((await context.params).resource)
  if (!resource.success)
    return {
      response: apiJson({ error: 'Invalid view resource.' }, { status: 422 }),
    }
  return { ...auth, resource: resource.data }
}

export async function GET(_request: Request, context: Context) {
  const access = await scope(context)
  if (access.response) return access.response
  const { orgId, userId, resource } = access
  const stored = await readPersonalViews(orgId, userId).catch(() => null)
  return stored?.data
    ? apiJson({ data: getNamedViewPreference(stored.data.views, resource) })
    : apiJson(
        { error: 'View preferences could not be loaded.' },
        { status: 503 }
      )
}

export async function PATCH(request: Request, context: Context) {
  const access = await scope(context)
  if (access.response) return access.response
  const mutation = mutationSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!mutation.success)
    return apiJson(
      { error: 'Invalid view preference change.' },
      { status: 422 }
    )
  const { orgId, userId, resource } = access
  const { operation } = mutation.data
  const ref =
    'viewRef' in mutation.data ? (mutation.data.viewRef ?? null) : null
  const stored = await readPersonalViews(orgId, userId).catch(() => null)
  if (!stored?.data)
    return apiJson(
      { error: 'View preferences could not be loaded.' },
      { status: 503 }
    )
  const current = getNamedViewPreference(stored.data.views, resource)
  const next = {
    ...current,
    ...(ref && operation === 'pin'
      ? {
          pinnedViewRefs: [
            ...new Set([...(current.pinnedViewRefs ?? []), ref]),
          ],
        }
      : ref && operation === 'unpin'
        ? {
            pinnedViewRefs:
              current.pinnedViewRefs?.filter((pin) => pin !== ref) ?? [],
          }
        : 'viewRefs' in mutation.data
          ? {
              pinnedViewRefs: reorderPinned(
                current.pinnedViewRefs,
                mutation.data.viewRefs
              ),
            }
          : {}),
    defaultViewRef:
      operation === 'set-default'
        ? ref
        : operation === 'clear-default' &&
            (!ref || ref === current.defaultViewRef)
          ? null
          : current.defaultViewRef,
    favoriteViewRefs:
      operation === 'favorite' && ref
        ? [...new Set([...current.favoriteViewRefs, ref])]
        : operation === 'unfavorite'
          ? current.favoriteViewRefs.filter((saved) => saved !== ref)
          : current.favoriteViewRefs,
  }
  const candidate = viewPreferenceMapSchema.safeParse({
    ...stored.data.views,
    [resource]: next,
  })
  if (!candidate.success)
    return apiJson(
      { error: 'Too many saved view preferences.' },
      { status: 422 }
    )
  const result = await projects.preferences.set(
    orgId,
    VIEW_PREFERENCES_KEY,
    {
      value: candidate.data,
      scopeType: 'user',
      scopeId: userId,
      expectedRevision: stored.data.revision,
    },
    { actorUserId: userId }
  )
  if (result.error?.code === 'projects/preference-revision-conflict')
    return apiJson(
      { error: 'Your view preferences changed on another device.' },
      { status: 409 }
    )
  if (result.error || !result.data)
    return apiJson(
      { error: 'View preferences could not be saved.' },
      { status: 503 }
    )
  return apiJson({ data: next })
}
