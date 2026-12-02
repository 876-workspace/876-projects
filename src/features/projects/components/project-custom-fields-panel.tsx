import type {
  ProjectCustomField,
  ProjectCustomFieldValue,
} from '@876/projects/contracts'
import { Section, SectionHeader } from '@/components/patterns/section'
import { Card, CardContent } from '@/design-system/data/card'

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
    <Section aria-label="Project fields">
      <SectionHeader title="Project fields" />
      <Card>
        <CardContent>
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
            {fields.map((field) => (
              <div key={field.id}>
                <dt className="text-fg-muted text-caption font-medium">
                  {field.label}
                </dt>
                <dd className="text-fg text-small mt-1">
                  {formatValue(byId.get(field.id)?.value ?? null)}
                </dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </Section>
  )
}
