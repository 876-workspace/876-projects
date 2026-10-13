'use client'

/** The instantiate request's three inclusion flags, as submitted by the form. */
export type InstantiateOptionsValues = {
  includeWorkItems: boolean
  includeDependencies: boolean
  includeBudgets: boolean
}

/** Everything the template carries is included unless the caller says otherwise. */
export const INSTANTIATE_OPTION_DEFAULTS: InstantiateOptionsValues = {
  includeWorkItems: true,
  includeDependencies: true,
  includeBudgets: true,
}

const OPTIONS: {
  name: keyof InstantiateOptionsValues
  label: string
  description: string
}[] = [
  {
    name: 'includeWorkItems',
    label: 'Work items',
    description: 'Milestones, task lists, and work items',
  },
  {
    name: 'includeDependencies',
    label: 'Dependencies',
    description: 'Links between the new work items',
  },
  {
    name: 'includeBudgets',
    label: 'Budgets',
    description: 'Budget defaults from the template',
  },
]

/**
 * Uncontrolled Projects checkbox group: every box is a named native control,
 * so a surrounding form reads "true" per checked flag with no state or
 * callbacks. An unchecked box submits nothing, which the reader treats as
 * false — identical to the previous shared rendering.
 */
export function ProjectsInstantiateOptions({
  defaultValues,
}: {
  defaultValues?: Partial<InstantiateOptionsValues>
}) {
  const values = { ...INSTANTIATE_OPTION_DEFAULTS, ...defaultValues }

  return (
    <fieldset>
      <legend className="text-fg text-[12.5px] font-medium">
        Include in the new project
      </legend>
      <div className="mt-2 flex flex-col gap-2.5">
        {OPTIONS.map((option) => (
          <label
            key={option.name}
            className="flex cursor-pointer items-start gap-2.5"
          >
            <input
              id={option.name}
              name={option.name}
              type="checkbox"
              value="true"
              defaultChecked={values[option.name]}
              className="border-line-strong accent-primary mt-0.5 size-4 shrink-0 cursor-pointer rounded"
            />
            <span className="min-w-0">
              <span className="text-fg block text-[12.5px] font-medium">
                {option.label}
              </span>
              <span className="text-fg-muted block text-[11.5px]">
                {option.description}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
