import type { ViewPreference } from '@/lib/personalization/views'

/**
 * Table density (D04): comfortable rows by default, compact as an option. A
 * list's choice is stored with the view-preference mechanism under
 * `<list>.density`: the default view `system:compact` is compact, no default
 * is comfortable.
 */
type TableDensity = 'comfortable' | 'compact'

/** The lists whose density the view-preference route stores. */
type DensityList = 'users' | 'organizations' | (string & {})

const COMPACT_VIEW_REF = 'system:compact'

function densityResource(list: DensityList) {
  return `${list}.density` as const
}

function densityFromPreference(
  preference: ViewPreference | undefined
): TableDensity {
  return preference?.defaultViewRef === COMPACT_VIEW_REF
    ? 'compact'
    : 'comfortable'
}

export { COMPACT_VIEW_REF, densityFromPreference, densityResource }
export type { DensityList, TableDensity }
