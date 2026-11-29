import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      // Custom text-size utilities (see the Projects theme). Without this,
      // stock tailwind-merge files them under text color and drops the size
      // whenever a color follows it in the same cn() call.
      'font-size': [
        'text-display',
        'text-title',
        'text-stat',
        'text-heading',
        'text-body',
        'text-caption',
        'text-small',
        'text-tiny',
      ],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Convert an arbitrary string to a URL-safe slug (lowercase, hyphens only). */
export function toSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * Resolves a `?status` query value for a list page or section whose default is
 * a specific status (Active) rather than "All" —
 * `.claude/rules/app-layout.md` §5.
 *
 * - `?status=all` is the explicit "no filter" value: it is written into the URL
 *   and translated to `undefined` at the service call.
 * - a value in `knownStatuses` is used as-is.
 * - absent or unknown resolves to `defaultValue` (`active`).
 */
export function resolveStatusFilter(
  raw: string | null | undefined,
  knownStatuses: readonly string[],
  defaultValue = 'active'
): string {
  if (raw === 'all') return 'all'
  if (raw && knownStatuses.includes(raw)) return raw
  return defaultValue
}
