/**
 * View menu items and refs (876 Views, D01, D06). Pure helpers, safe to call
 * from a server component that builds a page's views.
 */

export type ViewRef = `system:${string}` | `saved:${string}`

/** One row of the view menu. */
export type ViewMenuItem = {
  /** `system:<id>` for a standard view, `saved:<id>` for a saved view. */
  ref: ViewRef
  label: string
  /** The page title while this view is selected. Defaults to `label`. */
  headingLabel?: string
  count?: number
  /** `footer` lists the view below the sections, with its icon (Archived, Trashed). */
  placement?: 'menu' | 'footer'
  /** Icon name for a footer view: `archive` or `trash`. */
  icon?: string
  /** A saved view whose definition no longer validates. */
  needsRepair?: boolean
  /** A saved view the person owns ("My views"); otherwise "Shared with me". */
  owned?: boolean
  /** The person may edit or delete this saved view. */
  canEdit?: boolean
  /** Navigate here instead of the list URL for this view. */
  href?: string
}

/** A standard view of a list that still filters through a plain URL value (`?status=active`). */
export type PlainViewOption = Omit<ViewMenuItem, 'ref'> & { value: string }

const SYSTEM = 'system:'
const SAVED = 'saved:'

/** A full ref from a bare value (`active` → `system:active`); full refs pass through. */
export function toViewRef(value: string): ViewRef {
  if (value.startsWith(SYSTEM) || value.startsWith(SAVED))
    return value as ViewRef
  return `${SYSTEM}${value}`
}

/** Standard views from plain values, for lists using `paramKey="status"` (D06). */
export function plainViews(
  options: readonly PlainViewOption[]
): ViewMenuItem[] {
  return options.map(({ value, ...item }) => ({
    ...item,
    ref: toViewRef(value),
  }))
}

/** The URL value for a ref: the full ref under `view`, the bare id under any other key. */
export function viewParamValue(ref: ViewRef, paramKey: string): string {
  if (paramKey === 'view') return ref
  return ref.startsWith(SYSTEM) ? ref.slice(SYSTEM.length) : ref
}
