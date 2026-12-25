import {
  viewPreferenceSchema,
  type ViewPreference,
} from '@/lib/personalization/views'

export type ViewPreferenceAction =
  | 'favorite'
  | 'unfavorite'
  | 'set-default'
  | 'clear-default'
  | 'pin'
  | 'unpin'
  | 'reorder-pins'

const STORAGE_PREFIX = 'projects:view-preference:'
const EMPTY: ViewPreference = { defaultViewRef: null, favoriteViewRefs: [] }

export function readStoredViewPreference(
  resource: string
): ViewPreference | undefined {
  if (typeof window === 'undefined') return undefined
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${resource}`)
    if (!raw) return undefined
    const parsed = viewPreferenceSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

export async function fetchViewPreference(
  resource: string,
  signal: AbortSignal
) {
  const response = await fetch(
    `/api/view-preferences/${encodeURIComponent(resource)}`,
    {
      cache: 'no-store',
      signal,
    }
  )
  if (!response.ok) throw new Error('Could not load view preference.')
  return viewPreferenceSchema.parse((await response.json()).data)
}

export async function updateViewPreference(
  resource: string,
  operation: ViewPreferenceAction,
  viewRef?: string,
  viewRefs?: readonly string[]
): Promise<ViewPreference> {
  if (!resource.endsWith('.density')) {
    const response = await fetch(
      `/api/view-preferences/${encodeURIComponent(resource)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          operation,
          ...(viewRef ? { viewRef } : {}),
          ...(viewRefs ? { viewRefs } : {}),
        }),
        cache: 'no-store',
      }
    )
    if (!response.ok) throw new Error('Could not save view preference.')
    return viewPreferenceSchema.parse((await response.json()).data)
  }
  const current = readStoredViewPreference(resource) ?? EMPTY
  const next: ViewPreference = {
    defaultViewRef:
      operation === 'set-default'
        ? (viewRef ?? null)
        : operation === 'clear-default'
          ? null
          : current.defaultViewRef,
    favoriteViewRefs:
      operation === 'favorite' && viewRef
        ? [...new Set([...current.favoriteViewRefs, viewRef])]
        : operation === 'unfavorite'
          ? current.favoriteViewRefs.filter((item) => item !== viewRef)
          : current.favoriteViewRefs,
  }
  const validated = viewPreferenceSchema.parse(next)
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        `${STORAGE_PREFIX}${resource}`,
        JSON.stringify(validated)
      )
    } catch {
      // Private browsing — state still updates for this page load.
    }
  }
  return validated
}
