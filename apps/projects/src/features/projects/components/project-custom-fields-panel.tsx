import type {
  ProjectCustomField,
  ProjectCustomFieldValue,
} from '@876/projects/contracts'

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
    <section aria-label="Project fields" className="flex flex-col gap-2">
      <h3 className="text-fg text-[13px] font-medium">Project fields</h3>
      <dl className="border-line grid gap-x-6 gap-y-3 border-y py-4 sm:grid-cols-3">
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
    </section>
  )
}
