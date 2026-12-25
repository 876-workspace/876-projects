'use client'

import { RecordSectionTabs } from '@/features/records/record-section-tabs'

export function IssueTabs({
  issueRef,
  canViewDelivery,
}: {
  issueRef: string
  canViewDelivery: boolean
}) {
  const base = `/issues/${encodeURIComponent(issueRef)}`
  return (
    <RecordSectionTabs
      label="Issue sections"
      tabs={[
        { label: 'Overview', href: base, icon: 'overview', exact: true },
        ...(canViewDelivery
          ? [{ label: 'Runs', href: `${base}/runs`, icon: 'runs' as const }]
          : []),
        { label: 'Files', href: `${base}/files`, icon: 'files' },
      ]}
    />
  )
}
