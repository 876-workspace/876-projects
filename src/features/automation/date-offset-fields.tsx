'use client'

import { useId } from 'react'
import {
  automationDateFieldSchema,
  type AutomationDateOffset,
} from '@876/projects/contracts'
import { Input } from '@/design-system/forms/input'
import { Label } from '@/design-system/forms/label'
import { NativeSelect } from '@/design-system/forms/native-select'

const LABELS: Record<AutomationDateOffset['field'], string> = {
  'issue.dueDate': 'Issue due date',
  'issue.plannedStartDate': 'Issue planned start',
  'issue.plannedFinishDate': 'Issue planned finish',
  'goal.startDate': 'Goal start date',
  'goal.targetDate': 'Goal target date',
  'project.startDate': 'Project start date',
  'project.targetDate': 'Project target date',
}

export function DateOffsetFields({
  value,
  onChange,
}: {
  value: AutomationDateOffset
  onChange: (next: AutomationDateOffset) => void
}) {
  const id = useId()
  return (
    <fieldset className="flex flex-wrap gap-3">
      <legend className="sr-only">Date offset</legend>
      <div>
        <Label htmlFor={`${id}-field`}>Record date</Label>
        <NativeSelect
          id={`${id}-field`}
          value={value.field}
          onChange={(event) => {
            const field = automationDateFieldSchema.safeParse(
              event.target.value
            )
            if (field.success) onChange({ ...value, field: field.data })
          }}
        >
          {automationDateFieldSchema.options.map((field) => (
            <option key={field} value={field}>
              {LABELS[field]}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div>
        <Label htmlFor={`${id}-days`}>Days offset</Label>
        <Input
          id={`${id}-days`}
          type="number"
          required
          min={-365}
          max={365}
          step={1}
          value={Number.isNaN(value.days) ? '' : value.days}
          onChange={(event) =>
            onChange({ ...value, days: event.currentTarget.valueAsNumber })
          }
          aria-describedby={`${id}-hint`}
        />
        <p className="text-fg-muted text-caption" id={`${id}-hint`}>
          Use a negative number for before, 0 for on the date, and a positive
          number for after.
        </p>
      </div>
    </fieldset>
  )
}
