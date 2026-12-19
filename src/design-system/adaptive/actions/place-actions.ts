import type { SizeClass } from '../environment/types'
import type { PageAction } from './types'

export type PlacedActions = {
  primary: PageAction | null
  secondary: PageAction[]
  overflow: PageAction[]
}

const isDevelopment = process.env.NODE_ENV !== 'production'

/**
 * Where each action goes for a size class.
 *
 * - expanded and medium: the primary is a labelled button, secondaries are
 *   outline buttons before it, overflow is the `⋯` menu.
 * - compact: the primary is an icon in the top-bar capsule; secondaries join
 *   the `⋯` menu after the overflow items. On a resource list,
 *   `ResourceList.Header` hands them to the Display sheet instead (D12).
 *
 * In development it throws on a second primary and on an overflow action
 * without an icon, because every menu row carries one.
 */
export function placeActions(
  actions: readonly PageAction[],
  size: SizeClass
): PlacedActions {
  const primaries = actions.filter((action) => action.placement === 'primary')
  const secondary = actions.filter((action) => action.placement === 'secondary')
  const overflow = actions.filter((action) => action.placement === 'overflow')

  if (isDevelopment) {
    if (primaries.length > 1)
      throw new Error(
        `Only one primary page action is allowed; got ${primaries
          .map((action) => action.id)
          .join(', ')}`
      )
    const bare = overflow.find((action) => !action.icon)
    if (bare)
      throw new Error(
        `Overflow page action "${bare.id}" needs an icon: every menu row carries one`
      )
  }

  const primary = primaries[0] ?? null
  if (size === 'compact')
    return { primary, secondary: [], overflow: [...overflow, ...secondary] }
  return { primary, secondary, overflow }
}

/**
 * Splits menu actions into groups by `group`, in first-seen order. Actions
 * without a group share one unnamed group.
 */
export function groupActions(actions: readonly PageAction[]): PageAction[][] {
  const groups = new Map<string, PageAction[]>()
  for (const action of actions) {
    const key = action.group ?? ''
    const group = groups.get(key)
    if (group) group.push(action)
    else groups.set(key, [action])
  }
  return [...groups.values()]
}
