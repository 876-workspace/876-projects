import { RecordSectionTabs } from '@/features/records/record-section-tabs'

export function PlanTabs({
  projectId,
  planId,
  canEdit,
}: {
  projectId: string
  planId: string
  canEdit: boolean
}) {
  const base = `/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planId)}`
  return (
    <RecordSectionTabs
      label="Plan sections"
      tabs={[
        { label: 'Overview', href: base, icon: 'overview', exact: true },
        { label: 'Phases', href: `${base}/phases`, icon: 'plans' },
        ...(canEdit
          ? [{ label: 'Work', href: `${base}/work`, icon: 'work' as const }]
          : []),
      ]}
    />
  )
}
