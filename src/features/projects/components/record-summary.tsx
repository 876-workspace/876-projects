import type { CustomRecordDetailLayout } from '@876/projects/contracts'
import { RecordDetailLayout } from './record-detail-layout.js'
import { formatRecordValue } from '@/features/custom-modules/record-value'
import type {
  CustomModuleRecord,
  CustomModuleStatus,
} from '@/features/custom-modules/types'

import { ProjectsRecordStatusBadge } from '@/features/projects/components/record-status-badge'

export type ProjectsRecordSummaryField = {
  fieldKey: string
  label: string
  fieldType?: string
}

export type ProjectsRecordSummaryProps = {
  record: CustomModuleRecord
  statuses?: readonly CustomModuleStatus[]
  fields?: readonly ProjectsRecordSummaryField[]
  detailLayout?: CustomRecordDetailLayout
}

/** Projects-owned record summary header. */
export function ProjectsRecordSummary({
  record,
  statuses,
  fields = [],
  detailLayout,
}: ProjectsRecordSummaryProps) {
  return (
    <div data-slot="record-summary" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-fg text-small font-medium">{record.title}</h3>
        <ProjectsRecordStatusBadge
          statusKey={record.statusKey}
          statuses={statuses}
        />
      </div>
      {detailLayout ? <RecordDetailLayout definition={detailLayout} fields={fields} values={record.values} /> : fields.length === 0 ? null : (
        <dl className="border-line grid gap-x-6 gap-y-3 border-y py-4 sm:grid-cols-2">
          {fields.map((field) => (
            <div key={field.fieldKey}>
              <dt className="text-fg-muted text-caption font-medium">
                {field.label}
              </dt>
              <dd className="text-fg text-small mt-1">
                {formatRecordValue(record.values[field.fieldKey])}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}
