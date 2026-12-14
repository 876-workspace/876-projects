import type { CustomRecordDetailLayout } from '@876/projects/contracts'
import type { ProjectsRecordSummaryField } from './record-summary.js'

export type DetailProperty = ProjectsRecordSummaryField & {
  fieldType?: string
}
type Section = {
  id: string
  title: string
  area: 'main' | 'sidebar'
  fields: DetailProperty[]
}

export function arrangeDetailProperties(
  fields: readonly DetailProperty[],
  definition: CustomRecordDetailLayout
) {
  const remaining = new Map(fields.map((field) => [field.fieldKey, field]))
  function select(keys: readonly string[]) {
    const found: DetailProperty[] = []
    for (const key of keys) {
      const field = remaining.get(key)
      if (field) {
        found.push(field)
        remaining.delete(key)
      }
    }
    return found
  }
  for (const key of definition.hidden) remaining.delete(key)
  const pinned = select(definition.pinned)
  const groups: Section[] = definition.groups
    .map((group) => ({
      id: group.id,
      title: group.title,
      area: group.area,
      fields: select(group.propertyKeys),
    }))
    .filter((group) => group.fields.length > 0)
  const rest = [...remaining.values()]
  if (rest.length)
    groups.push({
      id: 'default',
      title: groups.length ? 'Other properties' : 'Properties',
      area: 'main',
      fields: rest,
    })
  return { pinned, groups }
}

const dateFormat = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeZone: 'UTC',
})
function displayValue(field: DetailProperty, value: unknown) {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (Array.isArray(value)) return value.length ? value.join(', ') : '—'
  if (field.fieldType === 'date' && typeof value === 'number') {
    const date = new Date(value * 1000)
    if (!Number.isNaN(date.getTime())) return dateFormat.format(date)
  }
  return typeof value === 'string' || typeof value === 'number'
    ? String(value)
    : '—'
}

function PropertyGroup({
  section,
  values,
}: {
  section: Section
  values: Readonly<Record<string, unknown>>
}) {
  return (
    <section
      className="border-line rounded-control border p-4"
      aria-label={section.title}
    >
      <h3 className="text-small font-semibold">{section.title}</h3>
      <dl
        className={`mt-3 grid gap-3 ${section.area === 'main' ? 'sm:grid-cols-2' : ''}`}
      >
        {section.fields.map((field) => (
          <div key={field.fieldKey} className="min-w-0">
            <dt className="text-fg-muted text-caption font-medium">
              {field.label}
            </dt>
            <dd className="text-fg text-small mt-1 break-words">
              {displayValue(field, values[field.fieldKey])}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

export function RecordDetailLayout({
  definition,
  fields,
  values,
}: {
  definition: CustomRecordDetailLayout
  fields: readonly DetailProperty[]
  values: Readonly<Record<string, unknown>>
}) {
  const { pinned, groups } = arrangeDetailProperties(fields, definition)
  const main = groups.filter((group) => group.area === 'main')
  const sidebar = groups.filter((group) => group.area === 'sidebar')
  return (
    <div className="min-w-0 space-y-4" aria-label="Record detail properties">
      {pinned.length > 0 && (
        <PropertyGroup
          section={{
            id: 'pinned',
            title: 'Pinned properties',
            area: 'main',
            fields: pinned,
          }}
          values={values}
        />
      )}
      {(main.length > 0 || sidebar.length > 0) && (
        <div
          className={`grid gap-4 ${main.length && sidebar.length ? 'lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]' : ''}`}
        >
          {main.length > 0 && (
            <div className="min-w-0 space-y-4">
              {main.map((section) => (
                <PropertyGroup
                  key={section.id}
                  section={section}
                  values={values}
                />
              ))}
            </div>
          )}
          {sidebar.length > 0 && (
            <aside className="min-w-0 space-y-4" aria-label="Detail panel">
              {sidebar.map((section) => (
                <PropertyGroup
                  key={section.id}
                  section={section}
                  values={values}
                />
              ))}
            </aside>
          )}
        </div>
      )}
    </div>
  )
}
