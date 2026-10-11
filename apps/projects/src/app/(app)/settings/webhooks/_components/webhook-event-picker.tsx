'use client'

/** Projects-owned webhook event picker: named native checkboxes. */
export function ProjectsWebhookEventPicker({
  options,
  defaultSelected = [],
}: {
  options: readonly string[]
  defaultSelected?: readonly string[]
}) {
  return (
    <fieldset>
      <legend className="text-fg text-[12.5px] font-medium">Event types</legend>
      <div data-slot="webhook-event-picker" className="mt-2">
        {options.length === 0 ? (
          <p className="text-fg-muted text-[12.5px]">
            No event types available
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {options.map((option) => (
              <label
                key={option}
                className="flex cursor-pointer items-center gap-2.5"
              >
                <input
                  id={`event-type-${option}`}
                  name="eventTypes"
                  type="checkbox"
                  value={option}
                  defaultChecked={defaultSelected.includes(option)}
                  className="border-line-strong accent-primary size-4 shrink-0 cursor-pointer rounded"
                />
                <span className="text-fg font-mono text-[12px]">{option}</span>
              </label>
            ))}
          </div>
        )}
      </div>
    </fieldset>
  )
}
