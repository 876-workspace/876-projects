import 'server-only'

import { cookies } from 'next/headers'
import {
  viewPreferenceCookie,
  viewPreferenceSchema,
  type ViewPreference,
} from './views'

function parsePreference(
  value: string | undefined
): ViewPreference | undefined {
  if (!value) return undefined
  try {
    return viewPreferenceSchema.safeParse(JSON.parse(value)).data
  } catch {
    return undefined
  }
}

export async function resolveListView(
  resource: string,
  explicit: string | undefined,
  views: readonly { value: string }[],
  defaultValue: string
) {
  const preference = parsePreference(
    (await cookies()).get(viewPreferenceCookie(resource))?.value
  ) ?? { defaultViewRef: null, favoriteViewRefs: [] }
  const ref = preference.defaultViewRef
  const preferred = ref?.startsWith('system:')
    ? ref.slice('system:'.length)
    : undefined
  const candidate = explicit ?? preferred
  return {
    value:
      views.find((view) => view.value === candidate)?.value ?? defaultValue,
    preference,
  }
}
