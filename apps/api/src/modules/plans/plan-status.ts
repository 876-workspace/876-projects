export type PlanStatus = 'draft' | 'active' | 'superseded' | 'completed'

export const PLAN_STATUS_TRANSITIONS: Record<PlanStatus, PlanStatus[]> = {
  draft: ['active', 'superseded'],
  active: ['superseded', 'completed'],
  superseded: ['active'],
  completed: [],
}

/**
 * Effective lifecycle status for a canonical Plan row.
 * Legacy rows in `projects_plans` may have a null `status`, which behaves
 * identically to `draft`.
 */
export function effectivePlanStatus(
  status: string | null | undefined
): string {
  return status ?? 'draft'
}

export function transitionPlanStatus(from: PlanStatus, to: PlanStatus) {
  if (from === to) return { ok: true as const }
  if (!PLAN_STATUS_TRANSITIONS[from].includes(to))
    return {
      ok: false as const,
      error: `Cannot move plan status from ${from} to ${to}.`,
    }
  return { ok: true as const }
}

/**
 * Valid lifecycle hops from a Plan's current status to `completed` respecting
 * `transitionPlanStatus`:
 * - `null` / `'draft'` -> `['active', 'completed']`
 * - `'active'` -> `['completed']`
 * - `'completed'` / `'superseded'` / unknown -> `[]`
 */
export function planCompletionHops(
  status: string | null | undefined
): PlanStatus[] {
  const current = effectivePlanStatus(status)
  if (current === 'completed' || current === 'superseded') return []
  if (current === 'active') {
    return transitionPlanStatus('active', 'completed').ok ? ['completed'] : []
  }
  if (current === 'draft') {
    return transitionPlanStatus('draft', 'active').ok &&
      transitionPlanStatus('active', 'completed').ok
      ? ['active', 'completed']
      : []
  }
  return []
}
