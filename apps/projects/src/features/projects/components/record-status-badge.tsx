import type { CustomModuleStatus } from '@876/projects-ui/custom-modules/types'

import { StatusDot } from '@/design-system/data/status-dot'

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
      return <StatusDot tone="positive">{resolved.label}</StatusDot>
    case 'in-progress':
      return <StatusDot tone="warning">{resolved.label}</StatusDot>
    default:
      return <StatusDot tone="neutral">{resolved.label}</StatusDot>
  }
}
