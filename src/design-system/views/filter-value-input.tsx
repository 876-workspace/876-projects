'use client'

import * as React from 'react'
import {
  type MoneyMinorAmount,
  type ResourceViewField,
  type ViewConditionValue,
  type ViewOperator,
} from '@876/projects/views'

import { Button } from '@/design-system/primitives/button'
import { Input } from '@/design-system/forms/input'
import { Label } from '@/design-system/forms/label'
import { MultiPicker } from './option-picker'
import { DatePresetInput } from './date-preset-input'
import { RelationPicker } from './relation-picker'
import {
  moneyMajorToMinor,
  moneyMinorToMajor,
  operatorNeedsValue,
} from '@/components/ui/views/filter-utils'

export interface FilterValueInputProps {
  field: ResourceViewField
  operator: ViewOperator
  value: ViewConditionValue | undefined
  onChange: (value: ViewConditionValue | undefined) => void
  onSubmit?: () => void
  /** Lets a date value switch between a preset (`relative`) and a custom range (`between`). */
  onOperatorChange?: (
    operator: ViewOperator,
    value: ViewConditionValue | undefined
  ) => void
  idPrefix?: string
}

export function FilterValueInput({
  field,
  operator,
  value,
  onChange,
  onSubmit,
  onOperatorChange,
  idPrefix = 'filter-val',
}: FilterValueInputProps) {
  if (!operatorNeedsValue(operator)) {
    return (
      <p className="text-fg-muted text-xs">
        No value required for this operator.
      </p>
    )
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' && onSubmit) {
      event.preventDefault()
      onSubmit()
    }
  }

  switch (field.type) {
    case 'text':
      return (
        <Input
          id={`${idPrefix}-text`}
          type="text"
          aria-label={`${field.label} value`}
          placeholder="Enter value…"
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          className="h-8 text-sm"
        />
      )

    case 'number': {
      if (operator === 'between') {
        const pair = Array.isArray(value) ? value : [undefined, undefined]
        const fromStr = typeof pair[0] === 'number' ? String(pair[0]) : ''
        const toStr = typeof pair[1] === 'number' ? String(pair[1]) : ''
        return (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label htmlFor={`${idPrefix}-min`} className="text-xs">
                Min
              </Label>
              <Input
                id={`${idPrefix}-min`}
                type="number"
                step="any"
                aria-label={`${field.label} minimum`}
                value={fromStr}
                onChange={(event) => {
                  const next =
                    event.target.value === ''
                      ? Number.NaN
                      : Number(event.target.value)
                  onChange([
                    next,
                    typeof pair[1] === 'number' ? pair[1] : Number.NaN,
                  ])
                }}
                onKeyDown={handleKeyDown}
                className="h-8 text-sm tabular-nums"
              />
            </div>
            <div>
              <Label htmlFor={`${idPrefix}-max`} className="text-xs">
                Max
              </Label>
              <Input
                id={`${idPrefix}-max`}
                type="number"
                step="any"
                aria-label={`${field.label} maximum`}
                value={toStr}
                onChange={(event) => {
                  const next =
                    event.target.value === ''
                      ? Number.NaN
                      : Number(event.target.value)
                  onChange([
                    typeof pair[0] === 'number' ? pair[0] : Number.NaN,
                    next,
                  ])
                }}
                onKeyDown={handleKeyDown}
                className="h-8 text-sm tabular-nums"
              />
            </div>
          </div>
        )
      }

      return (
        <Input
          id={`${idPrefix}-number`}
          type="number"
          step="any"
          aria-label={`${field.label} value`}
          placeholder="0"
          value={
            typeof value === 'number' && Number.isFinite(value)
              ? String(value)
              : ''
          }
          onChange={(event) => {
            if (event.target.value === '') {
              onChange(undefined)
              return
            }
            const next = Number(event.target.value)
            onChange(Number.isFinite(next) ? next : undefined)
          }}
          onKeyDown={handleKeyDown}
          className="h-8 text-sm tabular-nums"
        />
      )
    }

    case 'money':
      return (
        <MoneyValueInput
          field={field}
          operator={operator}
          value={value}
          onChange={onChange}
          onKeyDown={handleKeyDown}
          idPrefix={idPrefix}
        />
      )

    case 'date':
      return (
        <DateValueInput
          field={field}
          operator={operator}
          value={value}
          onChange={onChange}
          onKeyDown={handleKeyDown}
          onOperatorChange={onOperatorChange}
          idPrefix={idPrefix}
        />
      )

    case 'boolean': {
      const current = value === true
      return (
        <div
          role="radiogroup"
          aria-label={`${field.label} value`}
          className="flex gap-2"
        >
          <Button
            type="button"
            size="sm"
            variant={current ? 'default' : 'outline'}
            aria-pressed={current}
            onClick={() => onChange(true)}
            className="flex-1"
          >
            Yes
          </Button>
          <Button
            type="button"
            size="sm"
            variant={!current ? 'default' : 'outline'}
            aria-pressed={!current}
            onClick={() => onChange(false)}
            className="flex-1"
          >
            No
          </Button>
        </div>
      )
    }

    case 'enum':
      return (
        <MultiPicker
          label={`${field.label} values`}
          options={(field.options ?? []).map((option) => ({
            value: option.value,
            label: option.label,
          }))}
          values={Array.isArray(value) ? value.map(String) : []}
          onChange={(next) => onChange(next)}
        />
      )

    case 'relation':
      return field.options ? (
        <MultiPicker
          label={`${field.label} values`}
          options={field.options}
          values={Array.isArray(value) ? value.map(String) : []}
          onChange={(next) => onChange(next.length > 0 ? next : undefined)}
        />
      ) : (
        <RelationPicker
          field={field}
          value={value}
          onChange={onChange}
          idPrefix={idPrefix}
        />
      )
  }
}

function MoneyValueInput({
  field,
  operator,
  value,
  onChange,
  onKeyDown,
  idPrefix,
}: {
  field: ResourceViewField
  operator: ViewOperator
  value: ViewConditionValue | undefined
  onChange: (value: ViewConditionValue | undefined) => void
  onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void
  idPrefix: string
}) {
  const [singleText, setSingleText] = React.useState(() =>
    typeof value === 'number' || typeof value === 'string'
      ? moneyMinorToMajor(value as MoneyMinorAmount)
      : ''
  )
  const [minText, setMinText] = React.useState(() =>
    Array.isArray(value) && value[0] !== undefined
      ? moneyMinorToMajor(value[0] as MoneyMinorAmount)
      : ''
  )
  const [maxText, setMaxText] = React.useState(() =>
    Array.isArray(value) && value[1] !== undefined
      ? moneyMinorToMajor(value[1] as MoneyMinorAmount)
      : ''
  )

  if (operator === 'between') {
    return (
      <div className="grid grid-cols-2 gap-2">
        <div>
          <Label htmlFor={`${idPrefix}-money-min`} className="text-xs">
            Min
          </Label>
          <Input
            id={`${idPrefix}-money-min`}
            type="number"
            step="0.01"
            aria-label={`${field.label} minimum amount`}
            placeholder="0.00"
            value={minText}
            onChange={(event) => {
              const raw = event.target.value
              setMinText(raw)
              const minMinor = moneyMajorToMinor(raw)
              const maxMinor = moneyMajorToMinor(maxText)
              if (minMinor !== null && maxMinor !== null) {
                onChange([minMinor, maxMinor])
              } else {
                onChange(undefined)
              }
            }}
            onKeyDown={onKeyDown}
            className="h-8 text-sm tabular-nums"
          />
        </div>
        <div>
          <Label htmlFor={`${idPrefix}-money-max`} className="text-xs">
            Max
          </Label>
          <Input
            id={`${idPrefix}-money-max`}
            type="number"
            step="0.01"
            aria-label={`${field.label} maximum amount`}
            placeholder="0.00"
            value={maxText}
            onChange={(event) => {
              const raw = event.target.value
              setMaxText(raw)
              const minMinor = moneyMajorToMinor(minText)
              const maxMinor = moneyMajorToMinor(raw)
              if (minMinor !== null && maxMinor !== null) {
                onChange([minMinor, maxMinor])
              } else {
                onChange(undefined)
              }
            }}
            onKeyDown={onKeyDown}
            className="h-8 text-sm tabular-nums"
          />
        </div>
      </div>
    )
  }

  return (
    <Input
      id={`${idPrefix}-money`}
      type="number"
      step="0.01"
      aria-label={`${field.label} amount`}
      placeholder="0.00"
      value={singleText}
      onChange={(event) => {
        const raw = event.target.value
        setSingleText(raw)
        const minor = moneyMajorToMinor(raw)
        onChange(minor ?? undefined)
      }}
      onKeyDown={onKeyDown}
      className="h-8 text-sm tabular-nums"
    />
  )
}

function DateValueInput({
  field,
  operator,
  value,
  onChange,
  onKeyDown,
  onOperatorChange,
  idPrefix,
}: {
  field: ResourceViewField
  operator: ViewOperator
  value: ViewConditionValue | undefined
  onChange: (value: ViewConditionValue | undefined) => void
  onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void
  onOperatorChange?: (
    operator: ViewOperator,
    value: ViewConditionValue | undefined
  ) => void
  idPrefix: string
}) {
  if (operator === 'relative' || operator === 'between') {
    return (
      <DatePresetInput
        field={field}
        operator={operator}
        value={value}
        onChange={onChange}
        onOperatorChange={onOperatorChange}
      />
    )
  }

  return (
    <Input
      id={`${idPrefix}-date`}
      type="date"
      aria-label={`${field.label} date`}
      value={typeof value === 'string' ? value : ''}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={onKeyDown}
      className="h-8 text-sm"
    />
  )
}
