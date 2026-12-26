'use client'

import * as React from 'react'

import { createListViewApi } from '@/lib/client/list-views'

import {
  EntitySelect,
  type EntityOption,
} from '@/design-system/adaptive/pickers/entity-select'

type Props = Omit<
  React.ComponentProps<typeof EntitySelect>,
  'onSearch' | 'selected' | 'options'
> & {
  /** What the form already holds, shown until the person types. */
  options?: readonly EntityOption[]
  /**
   * Narrows what the search returns, for a form that may not offer every
   * record: one already linked, or one outside the chosen project.
   */
  offers?: (value: string) => boolean
  /** Searches inside one project: its goals, cycles and releases. */
  projectId?: string
}

// Records are searched as the issue list's filters search them, so the person
// sees what they may read there. Customers have their own list and permission.
const issueViews = createListViewApi('projects.issues')
const customerViews = createListViewApi('projects.customers')

/**
 * `EntitySelect` over the server's record search, for a form that picks a
 * person, team, project, goal, cycle, release or customer.
 */
export function RecordSelect({
  kind,
  options = [],
  offers,
  projectId,
  value,
  onValueChange,
  ...props
}: Props) {
  // A searched record is not in `options`, so keep it to name the trigger.
  const [picked, setPicked] = React.useState<EntityOption | null>(null)
  const offersRef = React.useRef(offers)
  const optionsRef = React.useRef(options)
  React.useEffect(() => {
    offersRef.current = offers
    optionsRef.current = options
  })

  // An edit form starts with a value the first page of options may not hold;
  // name it, so the trigger does not read as empty.
  React.useEffect(() => {
    if (!value || optionsRef.current.some((option) => option.value === value))
      return
    if (picked?.value === value) return
    const api = kind === 'customer' ? customerViews : issueViews
    let cancelled = false
    api
      .options({
        record: kind,
        ids: [value],
        ...(projectId ? { projectId } : {}),
      })
      .then((result) => {
        if (cancelled || result.error) return
        const found = result.data.options.find(
          (option) => option.value === value
        )
        if (found && (!offersRef.current || offersRef.current(found.value)))
          setPicked({ value: found.value, name: found.label })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [value, kind, projectId, picked])

  async function search(q: string): Promise<EntityOption[]> {
    const api = kind === 'customer' ? customerViews : issueViews
    const result = await api.options({
      record: kind,
      q,
      ...(projectId ? { projectId } : {}),
    })
    if (result.error) throw new Error(result.error.message)
    return result.data.options
      .filter((option) => !offers || offers(option.value))
      .map((option) => ({ value: option.value, name: option.label }))
  }

  return (
    <EntitySelect
      {...props}
      kind={kind}
      value={value}
      options={options}
      selected={picked}
      onSearch={search}
      onValueChange={(next, option) => {
        setPicked(option)
        onValueChange(next, option)
      }}
    />
  )
}

/** A `RecordSelect` that keeps its own value, for a form read by its fields. */
export function RecordFormSelect({
  defaultValue = '',
  excluded,
  only,
  ...props
}: Omit<Props, 'value' | 'onValueChange' | 'offers'> & {
  defaultValue?: string
  /** Records the search leaves out, such as ones already linked. */
  excluded?: readonly string[]
  /** The only records the search may offer, such as one customer's projects. */
  only?: readonly string[]
}) {
  const [value, setValue] = React.useState(defaultValue)
  return (
    <RecordSelect
      {...props}
      value={value}
      onValueChange={setValue}
      offers={(id) => !excluded?.includes(id) && (!only || only.includes(id))}
    />
  )
}
