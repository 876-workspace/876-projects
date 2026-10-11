import { formatRecordValue } from '@876/projects-ui/custom-modules/record-list'
import type {
  CustomModuleRecord,
  CustomModuleStatus,
} from '@876/projects-ui/custom-modules/types'

import { ProjectsRecordStatusBadge } from '@/features/projects/components/record-status-badge'

export type ProjectsRecordSummaryField = {
  fieldKey: string
  label: string
}

export type ProjectsRecordSummaryProps = {
  record: CustomModuleRecord
  statuses?: readonly CustomModuleStatus[]
  fields?: readonly ProjectsRecordSummaryField[]
}

/** Projects-owned record summary header. */
export function ProjectsRecordSummary({
  record,
  statuses,
  fields = [],
}: ProjectsRecordSummaryProps) {
  return (
    <div data-slot="record-summary" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-fg text-[13.5px] font-medium">{record.title}</h3>
        <ProjectsRecordStatusBadge
          statusKey={record.statusKey}
          statuses={statuses}
        />
      </div>
      {fields.length === 0 ? null : (
        <dl className="border-line grid gap-x-6 gap-y-3 border-y py-4 sm:grid-cols-2">
          {fields.map((field) => (
            <div key={field.fieldKey}>
              <dt className="text-fg-muted text-[11px] font-medium">
                {field.label}
              </dt>
              <dd className="text-fg mt-1 text-[12.5px]">
                {formatRecordValue(record.values[field.fieldKey])}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}
