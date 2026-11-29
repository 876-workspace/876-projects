'use client'

import { useState } from 'react'

import { cn } from '../../../lib/utils.js'
import {
  evaluateLayoutRules,
  DEFAULT_FIELD_STATE,
} from '@/features/layouts/evaluate-rules'
import type {
  FieldState,
  Layout,
  LayoutField,
  LayoutValues,
} from '@/features/layouts/types'
import { ProjectsFormRow } from '@/design-system/forms/projects-form-row'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsTextarea } from '@/design-system/primitives/projects-textarea'

/** How the host renders one field; the layout decides whether and where it shows. */
export type ProjectsLayoutFieldControl = {
  kind:
    | 'text'
    | 'textarea'
    | 'number'
    | 'date'
    | 'select'
    | 'multi-select'
    | 'boolean'
  options?: { value: string; label: string }[]
}

export type ProjectsLayoutFieldDescriptor = {
  fieldKey: string
  label: string
  control: ProjectsLayoutFieldControl
}

export type ProjectsLayoutRendererProps = {
  layout: Layout
  fields: ProjectsLayoutFieldDescriptor[]
  /** Values the fields start with, keyed by layout field key. */
  values?: LayoutValues
  /** Values controlled by the parent, keyed by layout field key. */
  controlledValues?: LayoutValues
  onValueChange?: (fieldKey: string, value: string | string[] | null) => void
  /** Prepended to every submitted name, so one form can host several renderers. */
  namePrefix?: string
}

function fieldId(namePrefix: string, fieldKey: string): string {
  return `${namePrefix}${fieldKey}`.replace(/[^a-zA-Z0-9_-]/g, '-')
}

function textValue(value: string | string[] | null | undefined): string {
  if (value === undefined || value === null) return ''

  return Array.isArray(value) ? value.join(', ') : value
}

function listValue(value: string | string[] | null | undefined): string[] {
  if (value === undefined || value === null) return []

  return Array.isArray(value) ? value : [value]
}

/**
 * Projects-owned layout renderer. Renders one layout as a plain form body:
 * every control is a named native input, so a surrounding `<form>` submits
 * the values without callbacks. Boolean fields submit "true"/"false" exactly
 * like the previous rendering: the hidden "false" input exists only while
 * the box is unchecked.
 */
export function ProjectsLayoutRenderer({
  layout,
  fields,
  values,
  controlledValues,
  onValueChange,
  namePrefix = '',
}: ProjectsLayoutRendererProps) {
  const [currentValues, setCurrentValues] = useState<LayoutValues>(() => ({
    ...values,
  }))

  const effectiveValues = { ...currentValues, ...controlledValues }
  const states = evaluateLayoutRules(layout, effectiveValues)
  const descriptors = new Map(fields.map((field) => [field.fieldKey, field]))

  function setValue(fieldKey: string, value: string | string[] | null) {
    setCurrentValues((current) => ({ ...current, [fieldKey]: value }))
    onValueChange?.(fieldKey, value)
  }

  function renderControl(
    descriptor: ProjectsLayoutFieldDescriptor,
    state: FieldState
  ) {
    const id = fieldId(namePrefix, descriptor.fieldKey)
    const name = `${namePrefix}${descriptor.fieldKey}`
    const value = effectiveValues[descriptor.fieldKey]

    switch (descriptor.control.kind) {
      case 'textarea':
        return (
          <ProjectsTextarea
            id={id}
            name={name}
            value={textValue(value)}
            required={state.required}
            disabled={state.disabled}
            onChange={(event) =>
              setValue(descriptor.fieldKey, event.target.value)
            }
          />
        )
      case 'number':
      case 'date':
      case 'text':
        return (
          <ProjectsInput
            id={id}
            name={name}
            type={descriptor.control.kind}
            value={textValue(value)}
            required={state.required}
            disabled={state.disabled}
            onChange={(event) =>
              setValue(descriptor.fieldKey, event.target.value)
            }
          />
        )
      case 'select':
        return (
          <ProjectsNativeSelect
            id={id}
            name={name}
            value={textValue(value)}
            required={state.required}
            disabled={state.disabled}
            onChange={(event) =>
              setValue(descriptor.fieldKey, event.target.value)
            }
          >
            <option value="">Select…</option>
            {(descriptor.control.options ?? []).map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </ProjectsNativeSelect>
        )
      case 'multi-select': {
        const selected = listValue(value)

        return (
          <div className="flex flex-col gap-2">
            {(descriptor.control.options ?? []).map((option) => {
              const optionId = `${id}-${option.value}`

              return (
                <label
                  key={option.value}
                  htmlFor={optionId}
                  className="text-fg text-caption flex w-fit cursor-pointer items-center gap-2 font-medium"
                >
                  <input
                    id={optionId}
                    name={name}
                    type="checkbox"
                    value={option.value}
                    checked={selected.includes(option.value)}
                    disabled={state.disabled}
                    onChange={(event) =>
                      setValue(
                        descriptor.fieldKey,
                        event.target.checked
                          ? [...selected, option.value]
                          : selected.filter((entry) => entry !== option.value)
                      )
                    }
                    className="border-line-strong accent-primary size-4 shrink-0 cursor-pointer rounded disabled:cursor-not-allowed disabled:opacity-50"
                  />
                  {option.label}
                </label>
              )
            })}
          </div>
        )
      }
      case 'boolean': {
        const checked = value === 'true'
        return (
          <>
            <input
              id={id}
              name={name}
              type="checkbox"
              value="true"
              checked={checked}
              required={state.required}
              disabled={state.disabled}
              onChange={(event) =>
                setValue(
                  descriptor.fieldKey,
                  event.target.checked ? 'true' : 'false'
                )
              }
              className="border-line-strong accent-primary size-4 cursor-pointer rounded disabled:cursor-not-allowed disabled:opacity-50"
            />
            {checked || state.disabled ? null : (
              <input type="hidden" name={name} value="false" />
            )}
          </>
        )
      }
    }
  }

  function renderField(field: LayoutField) {
    const descriptor = descriptors.get(field.fieldKey)
    if (!descriptor) return null

    const state = states[field.fieldKey] ?? DEFAULT_FIELD_STATE
    if (!state.visible) return null

    return (
      <ProjectsFormRow
        key={field.fieldKey}
        htmlFor={
          descriptor.control.kind === 'multi-select'
            ? undefined
            : fieldId(namePrefix, field.fieldKey)
        }
        label={descriptor.label}
        required={state.required}
        className={cn(field.width === 2 && 'sm:col-span-2')}
      >
        {renderControl(descriptor, state)}
      </ProjectsFormRow>
    )
  }

  return (
    <div data-slot="layout-renderer" className="flex flex-col gap-6">
      {layout.sections.map((section) => (
        <section
          key={section.key}
          data-slot="layout-section"
          className="flex flex-col gap-3"
        >
          <h3 className="text-fg text-small font-medium">{section.title}</h3>
          <div
            data-columns={section.columns}
            className={cn(
              'grid gap-3',
              section.columns === 2 && 'sm:grid-cols-2'
            )}
          >
            {section.fields.map((field) => renderField(field))}
          </div>
        </section>
      ))}
    </div>
  )
}
