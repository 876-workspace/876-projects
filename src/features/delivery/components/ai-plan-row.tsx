import type { AiPlan } from '@876/projects/contracts'

import { Badge } from '@/design-system/primitives/badge'
import { Button } from '@/design-system/primitives/button'

/** Formats a plan's included model families as a comma-separated list of names. */
export function formatPlanFamilies(plan: Pick<AiPlan, 'families'>): string {
  return plan.families
    .map((family) => family.familyName ?? family.familyKey)
    .join(', ')
}

/**
 * Row presentation for an AI subscription plan. Shared reference plans show a
 * "Shared" badge and never render edit or retire actions; organization-private
 * plans render those actions when handlers are supplied.
 */
export function AiPlanRow({
  plan,
  onEdit,
  onRetire,
}: {
  plan: AiPlan
  onEdit?: (plan: AiPlan) => void
  onRetire?: (plan: AiPlan) => void
}) {
  const familySummary = formatPlanFamilies(plan)
  const canEdit = !plan.shared && onEdit !== undefined
  const canRetire =
    !plan.shared && plan.status !== 'retired' && onRetire !== undefined

  return (
    <div className="border-line flex items-center justify-between gap-4 border-b py-3">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-fg text-small truncate font-medium">
            {plan.name}
          </span>
          {plan.shared ? (
            <Badge variant="pill" tone="neutral">
              Shared
            </Badge>
          ) : null}
        </div>
        {familySummary ? (
          <p className="text-fg-muted text-caption mt-1 truncate">
            {familySummary}
          </p>
        ) : null}
      </div>
      {canEdit || canRetire ? (
        <div className="flex shrink-0 items-center gap-2">
          {canEdit ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onEdit(plan)}
            >
              Edit
            </Button>
          ) : null}
          {canRetire ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onRetire(plan)}
            >
              Retire
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
