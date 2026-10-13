import type {
  ProjectCustomField,
  ProjectCustomFieldValue,
} from '@876/projects/contracts'

import { ProjectsCard } from '@/design-system/primitives/projects-card'
import {
  ProjectsSection,
  ProjectsSectionHeader,
} from '@/design-system/primitives/projects-section-header'

function formatValue(value: ProjectCustomFieldValue['value']): string {
  if (value === null) return '—'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (Array.isArray(value)) return value.length > 0 ? value.join(', ') : '—'
  return String(value)
}

export function ProjectCustomFieldsPanel({
  fields,
  values,
}: {
  fields: readonly ProjectCustomField[]
  values: readonly ProjectCustomFieldValue[]
}) {
  if (fields.length === 0) return null
  const byId = new Map(values.map((entry) => [entry.fieldId, entry]))

  return (
    <ProjectsSection aria-label="Project fields">
      <ProjectsSectionHeader title="Project fields" />
      <ProjectsCard>
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
          {fields.map((field) => (
            <div key={field.id}>
              <dt className="text-fg-muted text-[11px] font-medium">
                {field.label}
              </dt>
              <dd className="text-fg mt-1 text-[12.5px]">
                {formatValue(byId.get(field.id)?.value ?? null)}
              </dd>
            </div>
          ))}
        </dl>
      </ProjectsCard>
    </ProjectsSection>
  )
}
