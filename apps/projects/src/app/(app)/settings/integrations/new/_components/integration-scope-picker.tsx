'use client'

export const INTEGRATION_SCOPES = [
  'projects:read',
  'projects:write',
  'time:read',
  'time:write',
  'webhooks:manage',
] as const

export type IntegrationScope = (typeof INTEGRATION_SCOPES)[number]

const SCOPE_DESCRIPTIONS: Record<IntegrationScope, string> = {
  'projects:read': 'Read projects, milestones, and work items',
  'projects:write': 'Create and update projects and work items',
  'time:read': 'Read time entries and timesheets',
  'time:write': 'Log and edit time entries',
  'webhooks:manage': 'Manage webhook endpoints and deliveries',
}

/** Projects-owned scope picker: named native checkboxes. */
export function ProjectsIntegrationScopePicker({
  defaultSelected = [],
}: {
  defaultSelected?: readonly string[]
}) {
  return (
    <fieldset>
      <legend className="text-fg text-[12.5px] font-medium">Scopes</legend>
      <div
        data-slot="integration-scope-picker"
        className="mt-2 flex flex-col gap-2.5"
      >
        {INTEGRATION_SCOPES.map((scope) => (
          <label
            key={scope}
            className="flex cursor-pointer items-start gap-2.5"
          >
            <input
              id={`scope-${scope}`}
              name="scopes"
              type="checkbox"
              value={scope}
              defaultChecked={defaultSelected.includes(scope)}
              className="border-line-strong accent-primary mt-0.5 size-4 shrink-0 cursor-pointer rounded"
            />
            <span className="min-w-0">
              <span className="text-fg block font-mono text-[12px]">
                {scope}
              </span>
              <span className="text-fg-muted block text-[11.5px]">
                {SCOPE_DESCRIPTIONS[scope]}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
