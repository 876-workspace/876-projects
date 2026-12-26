'use client'

import { useId, useState } from 'react'
import type {
  PreferenceDefinitionSummary,
  PreferenceScopeType,
  ResolvedPreference,
} from '@876/projects'
import { USAGE_BUDGET_KEY } from '@876/projects/preferences'
import { sourceLabel } from './source-label.js'
import { UsageBudgetFields } from './usage-budget-fields.js'
import { cn } from '@/lib/utils'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Switch } from '@/design-system/forms/switch'
import { Input } from '@/design-system/forms/input'
import { Textarea } from '@/design-system/forms/textarea'
import { PostSubmitButton } from '@/design-system/primitives/post-submit-button'

export type PreferenceControlType =
  'select' | 'switch' | 'number' | 'text' | 'textarea'

export function getPreferenceControlType(
  jsonSchema: Record<string, unknown> | null | undefined
): PreferenceControlType {
  if (!jsonSchema) return 'text'
  if (Array.isArray(jsonSchema.enum)) return 'select'
  if (jsonSchema.type === 'boolean') return 'switch'
  if (jsonSchema.type === 'integer' || jsonSchema.type === 'number')
    return 'number'
  if (jsonSchema.type === 'string') return 'text'
  return 'textarea'
}

export interface PreferenceRowProps {
  definition: PreferenceDefinitionSummary
  resolved?: ResolvedPreference | null
  scope: {
    type: PreferenceScopeType
    id: string
    projectId?: string
  }
  canEdit: boolean
  returnTo: string
}

export function PreferenceRow({
  definition,
  resolved,
  scope,
  canEdit,
  returnTo,
}: PreferenceRowProps) {
  const isCurrentScope = resolved?.source === scope.type
  const isLocked = Boolean(resolved?.lockedBy)
  const isDisabled = !canEdit || isLocked
  const controlType = getPreferenceControlType(definition.jsonSchema)
  const isBudget = definition.key === USAGE_BUDGET_KEY

  const effectiveValue =
    resolved?.value !== undefined && resolved?.value !== null
      ? resolved.value
      : definition.default

  const [boolVal, setBoolVal] = useState<boolean>(() =>
    typeof effectiveValue === 'boolean'
      ? effectiveValue
      : Boolean(effectiveValue)
  )
  const [numVal, setNumVal] = useState<string>(() =>
    typeof effectiveValue === 'number'
      ? String(effectiveValue)
      : String(effectiveValue ?? 0)
  )
  const [strVal, setStrVal] = useState<string>(() =>
    typeof effectiveValue === 'string'
      ? effectiveValue
      : String(effectiveValue ?? '')
  )
  const [jsonText, setJsonText] = useState<string>(() => {
    if (typeof effectiveValue === 'string') return effectiveValue
    if (effectiveValue === undefined || effectiveValue === null) return ''
    try {
      return JSON.stringify(effectiveValue, null, 2)
    } catch {
      return String(effectiveValue)
    }
  })

  let encodedValue: string
  if (controlType === 'switch') {
    encodedValue = JSON.stringify(boolVal)
  } else if (controlType === 'number') {
    encodedValue = JSON.stringify(Number(numVal))
  } else if (controlType === 'select' || controlType === 'text') {
    encodedValue = JSON.stringify(strVal)
  } else {
    encodedValue = jsonText
  }

  const expectedRevision =
    isCurrentScope && resolved?.revision ? String(resolved.revision) : '0'

  const labelId = useId()

  const srcText = sourceLabel(
    resolved ?? {
      source: 'default',
      lockedBy: null,
      key: definition.key,
      value: definition.default,
      sourceScopeId: null,
      revision: null,
      enforced: definition.enforced,
    }
  )

  const options = Array.isArray(definition.jsonSchema?.enum)
    ? (definition.jsonSchema.enum as unknown[]).map(String)
    : []

  return (
    <li className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-2">
            <span id={labelId} className="text-small text-fg font-medium">
              {definition.label}
            </span>
            <span className="text-caption text-fg-muted font-normal">
              {srcText}
            </span>
          </div>
          <p className="text-caption text-fg-muted mt-1">
            {definition.description}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <form
          action={`/api/preferences/${encodeURIComponent(definition.key)}`}
          method="post"
          className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
        >
          <input type="hidden" name="scopeType" value={scope.type} />
          <input type="hidden" name="scopeId" value={scope.id} />
          {scope.projectId ? (
            <input type="hidden" name="projectId" value={scope.projectId} />
          ) : null}
          <input
            type="hidden"
            name="expectedRevision"
            value={expectedRevision}
          />
          <input type="hidden" name="returnTo" value={returnTo} />
          <input type="hidden" name="action" value="set" />
          {isBudget ? null : (
            <input type="hidden" name="value" value={encodedValue} />
          )}

          <div className={cn('min-w-44 flex-1', !isBudget && 'max-w-md')}>
            {isBudget ? (
              <UsageBudgetFields
                name="value"
                value={resolved?.value}
                labelledBy={labelId}
                disabled={isDisabled}
              />
            ) : controlType === 'select' ? (
              <NativeSelect
                aria-labelledby={labelId}
                aria-label={definition.label}
                disabled={isDisabled}
                value={strVal}
                onChange={(e) => setStrVal(e.target.value)}
              >
                {options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </NativeSelect>
            ) : controlType === 'switch' ? (
              <Switch
                aria-labelledby={labelId}
                aria-label={definition.label}
                checked={boolVal}
                disabled={isDisabled}
                onCheckedChange={(checked) => setBoolVal(checked)}
              />
            ) : controlType === 'number' ? (
              <Input
                type="number"
                aria-labelledby={labelId}
                aria-label={definition.label}
                min={
                  typeof definition.jsonSchema?.minimum === 'number'
                    ? definition.jsonSchema.minimum
                    : undefined
                }
                max={
                  typeof definition.jsonSchema?.maximum === 'number'
                    ? definition.jsonSchema.maximum
                    : undefined
                }
                disabled={isDisabled}
                value={numVal}
                onChange={(e) => setNumVal(e.target.value)}
              />
            ) : controlType === 'text' ? (
              <Input
                type="text"
                aria-labelledby={labelId}
                aria-label={definition.label}
                disabled={isDisabled}
                value={strVal}
                onChange={(e) => setStrVal(e.target.value)}
              />
            ) : (
              <Textarea
                aria-labelledby={labelId}
                aria-label={definition.label}
                disabled={isDisabled}
                value={jsonText}
                onChange={(e) => setJsonText(e.target.value)}
              />
            )}
          </div>

          <PostSubmitButton variant="secondary" size="sm" disabled={isDisabled}>
            Save
          </PostSubmitButton>
        </form>

        {isCurrentScope ? (
          <form
            action={`/api/preferences/${encodeURIComponent(definition.key)}`}
            method="post"
            className="inline-flex items-center"
          >
            <input type="hidden" name="scopeType" value={scope.type} />
            <input type="hidden" name="scopeId" value={scope.id} />
            {scope.projectId ? (
              <input type="hidden" name="projectId" value={scope.projectId} />
            ) : null}
            <input
              type="hidden"
              name="expectedRevision"
              value={resolved?.revision ? String(resolved.revision) : '0'}
            />
            <input type="hidden" name="returnTo" value={returnTo} />
            <input type="hidden" name="action" value="clear" />
            <PostSubmitButton
              variant="secondary"
              size="sm"
              disabled={isDisabled}
            >
              Reset
            </PostSubmitButton>
          </form>
        ) : null}
      </div>
    </li>
  )
}
