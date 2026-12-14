import { buildFilterHref, buildParamsUrl, toSearchParams, type FilterQueryInput } from './filter-href'
import type { ActiveFilterChip, UrlFilterField } from './list-filter-menu'

/**
 * Pure helper (usable in Server Components) that builds active removable chips
 * from current URL params and a list of filter field definitions.
 */
export function buildActiveFilterChips(
  basePath: string,
  currentParams: FilterQueryInput,
  fields: readonly UrlFilterField[],
  values?: Readonly<Record<string, string | undefined>>
): { chips: ActiveFilterChip[]; clearHref?: string } {
  const map = new Map<string, string>()
  if (currentParams instanceof URLSearchParams) {
    currentParams.forEach((v, k) => {
      if (v !== '') map.set(k, v)
    })
  } else {
    for (const [k, v] of Object.entries(currentParams)) {
      if (typeof v === 'string' && v !== '') map.set(k, v)
      else if (Array.isArray(v) && v[0]) map.set(k, v[0])
    }
  }
  if (values) {
    for (const [k, v] of Object.entries(values)) {
      if (v !== undefined && v !== '') map.set(k, v)
    }
  }

  const chips: ActiveFilterChip[] = []
  for (const field of fields) {
    const raw = map.get(field.paramKey)
    if (!raw) continue

    if (field.kind === 'select') {
      const def = field.defaultValue ?? ''
      if (raw === def) continue
      const match = field.options.find((opt) => opt.value === raw)
      chips.push({
        id: field.paramKey,
        field: field.label,
        value: match?.label ?? raw,
        removeHref: buildFilterHref(
          basePath,
          currentParams,
          field.paramKey,
          def,
          def
        ),
        removeLabel: `Remove ${field.label.toLowerCase()} filter`,
      })
    } else if (field.kind === 'checkbox') {
      const expected = field.trueValue ?? 'true'
      if (raw !== expected) continue
      chips.push({
        id: field.paramKey,
        value: field.label,
        removeHref: buildFilterHref(
          basePath,
          currentParams,
          field.paramKey,
          '',
          ''
        ),
        removeLabel: `Remove ${field.label.toLowerCase()} filter`,
      })
    } else {
      chips.push({
        id: field.paramKey,
        field: field.label,
        value: raw,
        removeHref: buildFilterHref(
          basePath,
          currentParams,
          field.paramKey,
          '',
          ''
        ),
        removeLabel: `Remove ${field.label.toLowerCase()} filter`,
      })
    }
  }

  let clearHref: string | undefined
  if (chips.length > 0) {
    const cleared = toSearchParams(currentParams)
    for (const field of fields) cleared.delete(field.paramKey)
    clearHref = buildParamsUrl(basePath, cleared)
  }

  return { chips, clearHref }
}
