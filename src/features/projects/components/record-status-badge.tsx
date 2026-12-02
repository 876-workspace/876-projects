import type { CustomModuleStatus } from '@/features/custom-modules/types'

import { Badge } from '@/design-system/primitives/badge'

export type ProjectsRecordStatusBadgeProps = {
  statusKey: string
  statuses?: readonly CustomModuleStatus[]
  label?: string
  category?: CustomModuleStatus['category']
}

function resolveStatus(
  statusKey: string,
  statuses: readonly CustomModuleStatus[] | undefined,
  label: string | undefined,
  category: CustomModuleStatus['category'] | undefined
): { label: string; category: CustomModuleStatus['category'] | null } {
  const match = statuses?.find((status) => status.key === statusKey)

  return {
    label: label ?? match?.label ?? statusKey,
    category: category ?? match?.category ?? null,
  }
}

/** Projects-owned record status indicator. */
export function ProjectsRecordStatusBadge({
  statusKey,
  statuses,
  label,
  category,
}: ProjectsRecordStatusBadgeProps) {
  const resolved = resolveStatus(statusKey, statuses, label, category)

  switch (resolved.category) {
    case 'done':
      return (
        <Badge variant="dot" tone="positive">
          {resolved.label}
        </Badge>
      )
    case 'in-progress':
      return (
        <Badge variant="dot" tone="warning">
          {resolved.label}
        </Badge>
      )
    default:
      return (
        <Badge variant="dot" tone="neutral">
          {resolved.label}
        </Badge>
      )
  }
}
