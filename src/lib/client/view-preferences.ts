import {
  viewPreferenceCookie,
  viewPreferenceSchema,
  type ViewPreference,
} from '@/lib/personalization/views'

export type ViewPreferenceAction =
  'favorite' | 'unfavorite' | 'set-default' | 'clear-default'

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

export async function updateViewPreference(
  resource: string,
  operation: ViewPreferenceAction,
  viewRef?: string
): Promise<ViewPreference> {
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
    if (resource.endsWith('.status')) {
      const encoded = encodeURIComponent(JSON.stringify(validated))
      document.cookie = `${viewPreferenceCookie(resource)}=${encoded}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`
    }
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
