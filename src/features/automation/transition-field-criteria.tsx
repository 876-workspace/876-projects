'use client'

import type { LayoutCondition } from '@876/projects/layout-rules'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Input } from '@/design-system/forms/input'
import { Button } from '@/design-system/primitives/button'

const OPERATORS: Record<LayoutCondition['op'], string> = {
  equals: 'Equals',
  'not-equals': 'Does not equal',
  in: 'Is one of',
  'is-empty': 'Is empty',
  'is-not-empty': 'Is not empty',
}

function needsValue(op: LayoutCondition['op']) {
  return op !== 'is-empty' && op !== 'is-not-empty'
}

export function TransitionFieldCriteria({
  fields,
  criteria,
  onChange,
}: {
  fields: readonly string[]
  criteria: LayoutCondition[]
  onChange: (criteria: LayoutCondition[]) => void
}) {
  function replace(index: number, criterion: LayoutCondition) {
    onChange(criteria.map((current, i) => (i === index ? criterion : current)))
  }

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Field criteria</legend>
      <p className="text-fg-muted text-sm">
        All conditions must match before the transition.
      </p>
      {criteria.map((criterion, index) => {
        const n = index + 1
        return (
          <div className="flex flex-wrap items-center gap-2" key={index}>
            <NativeSelect
              aria-label={`Criterion ${n} field`}
              value={criterion.fieldKey}
              onChange={(event) =>
                replace(index, { ...criterion, fieldKey: event.target.value })
              }
            >
              {!fields.includes(criterion.fieldKey) ? (
                <option value={criterion.fieldKey}>
                  {criterion.fieldKey} (unavailable)
                </option>
              ) : null}
              {fields.map((field) => (
                <option key={field} value={field}>
                  {field}
                </option>
              ))}
            </NativeSelect>
            <NativeSelect
              aria-label={`Criterion ${n} operator`}
              value={criterion.op}
              onChange={(event) => {
                const op = event.target.value as LayoutCondition['op']
                replace(index, {
                  fieldKey: criterion.fieldKey,
                  op,
                  ...(needsValue(op) ? { value: op === 'in' ? [] : '' } : {}),
                })
              }}
            >
              {Object.entries(OPERATORS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </NativeSelect>
            {needsValue(criterion.op) ? (
              <Input
                aria-label={`Criterion ${n} value`}
                placeholder={
                  criterion.op === 'in' ? 'Values, comma separated' : 'Value'
                }
                value={
                  Array.isArray(criterion.value)
                    ? criterion.value.join(', ')
                    : (criterion.value ?? '')
                }
                onChange={(event) => {
                  const input = event.target.value
                  replace(index, {
                    ...criterion,
                    value:
                      criterion.op === 'in' || Array.isArray(criterion.value)
                        ? input.split(',').map((value) => value.trim())
                        : input,
                  })
                }}
              />
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`Remove criterion ${n}`}
              onClick={() => onChange(criteria.filter((_, i) => i !== index))}
            >
              Remove
            </Button>
          </div>
        )
      })}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={criteria.length >= 20 || !fields.length}
        onClick={() =>
          onChange([
            ...criteria,
            {
              fieldKey: fields[0],
              op: 'is-not-empty',
            },
          ])
        }
      >
        Add criterion
      </Button>
    </fieldset>
  )
}
