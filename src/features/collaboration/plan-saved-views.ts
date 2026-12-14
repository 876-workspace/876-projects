import {
  savedPlanViewFilterSchema,
  savedPlanViewStatusSchema,
  type SavedPlanViewFilter,
  type SavedView,
} from '@876/projects/contracts'

import { buildParamsUrl } from '@/components/patterns/filter-href'
import type { ViewHeadingSection } from '@/design-system/data/view-heading'
import { PLAN_STATUS_VIEWS } from './plan-status-views'

export function planViewResource(projectId: string) {
  return `plans.${projectId.toLowerCase().replace(/[^a-z0-9-]/g, '-')}.status`
}

export function readProjectPlanViews(views: readonly SavedView[], projectId: string) {
  return views.flatMap((view) => {
    if (view.subjectType !== 'plan' || view.scopeType !== 'project' ||
        view.scopeId !== projectId || view.visibility !== 'personal') return []
    const filter = savedPlanViewFilterSchema.safeParse(view.filters)
    return filter.success ? [{ ...view, filters: filter.data }] : []
  })
}

export type ProjectPlanView = ReturnType<typeof readProjectPlanViews>[number]

export function resolvePlanViewQuery({
  query,
  preferences,
  views,
}: {
  query: URLSearchParams
  preferences: { defaultViewRef: string | null }
  views: readonly ProjectPlanView[]
}):
  | { kind: 'missing' }
  | { kind: 'ready'; filters: SavedPlanViewFilter; view?: ProjectPlanView } {
  const explicitRef = query.get('view')
  const explicitStatus = query.has('status')
  if (explicitStatus && !savedPlanViewStatusSchema.safeParse(query.get('status')).success)
    return { kind: 'missing' }
  const preferred = preferences.defaultViewRef
  const selected = explicitRef
    ? views.find((row) => row.id === explicitRef)
    : !explicitStatus && preferred?.startsWith('saved:')
      ? views.find((row) => row.id === preferred.slice('saved:'.length))
      : undefined
  if (query.has('view') && !selected) return { kind: 'missing' }
  const baseFilters = selected?.filters ?? { v: 1 as const }
  const status = savedPlanViewStatusSchema.safeParse(
    query.get('status') ??
      baseFilters.status ??
      (preferred?.startsWith('system:') ? preferred.slice('system:'.length) : 'active')
  ).data ?? 'active'
  const filters: SavedPlanViewFilter = { v: 1, status }
  for (const key of ['kind', 'goalId', 'q'] as const) {
    // Invalid explicit filters are not treated as blank or allowed to fall back
    // to broader results. An empty parameter explicitly removes a saved filter.
    const raw = query.get(key)
    if (raw === null) {
      Object.assign(filters, baseFilters[key] === undefined ? {} : { [key]: baseFilters[key] })
      continue
    }
    if (raw === '') continue
    const item = savedPlanViewFilterSchema.shape[key].safeParse(raw)
    if (!item.success) return { kind: 'missing' }
    Object.assign(filters, { [key]: item.data })
  }
  return { kind: 'ready', filters, view: selected }
}

export function planViewSections(
  base: string,
  query: URLSearchParams,
  views: readonly ProjectPlanView[]
): readonly ViewHeadingSection[] {
  const sections: ViewHeadingSection[] = [{
    label: 'Standard views',
    views: PLAN_STATUS_VIEWS.map((item) => {
      const next = new URLSearchParams(query)
      next.delete('view')
      next.set('status', item.value)
      return { ...item, href: buildParamsUrl(base, next) }
    }),
  }]
  if (views.length) sections.push({
    label: 'Saved views',
    views: views.map((view) => ({
      value: view.id, label: view.name,
      href: base + '?view=' + encodeURIComponent(view.id),
      viewRef: `saved:${view.id}`,
    })),
  })
  return sections
}
