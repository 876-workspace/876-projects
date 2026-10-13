'use client'

import { useState } from 'react'

import type { Blueprint, Transition } from '@876/projects-ui/automation/types'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsFieldLabel } from '@/design-system/primitives/projects-field-label'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'

export type BlueprintStateOption = { key: string; label: string }

export type BlueprintEditorProps = {
  initial: Blueprint
  availableStates: readonly BlueprintStateOption[]
  availableFieldKeys: readonly string[]
  permissionOptions: readonly string[]
}

function domId(...parts: string[]): string {
  return parts.join('-').replace(/[^a-zA-Z0-9_-]/g, '-')
}

function stateLabel(
  key: string,
  states: readonly BlueprintStateOption[]
): string {
  return states.find((state) => state.key === key)?.label ?? key
}

function createTransition(states: readonly BlueprintStateOption[]): Transition {
  return {
    id: null,
    fromStateKey: null,
    toStateKey: states[0]?.key ?? '',
    name: '',
    requiredPermission: null,
    requiredFieldKeys: [],
    requiresComment: false,
  }
}

/**
 * Projects-owned blueprint editor. Edits a work-item-type blueprint as a set
 * of transition rows and posts them as JSON in a `transitions` field.
 */
export function ProjectsBlueprintEditor({
  initial,
  availableStates,
  availableFieldKeys,
  permissionOptions,
}: BlueprintEditorProps) {
  const [transitions, setTransitions] = useState<Transition[]>(
    () => initial.transitions
  )

  const serialized = JSON.stringify(transitions)

  function updateTransition(index: number, patch: Partial<Transition>): void {
    setTransitions((current) =>
      current.map((transition, position) =>
        position === index ? { ...transition, ...patch } : transition
      )
    )
  }

  function toggleRequiredField(index: number, fieldKey: string): void {
    setTransitions((current) =>
      current.map((transition, position) => {
        if (position !== index) return transition
        const has = transition.requiredFieldKeys.includes(fieldKey)
        return {
          ...transition,
          requiredFieldKeys: has
            ? transition.requiredFieldKeys.filter((key) => key !== fieldKey)
            : [...transition.requiredFieldKeys, fieldKey],
        }
      })
    )
  }

  function addTransition(): void {
    setTransitions((current) => [...current, createTransition(availableStates)])
  }

  function removeTransition(index: number): void {
    setTransitions((current) =>
      current.filter((_, position) => position !== index)
    )
  }

  const grouped = availableStates.map((state) => ({
    state,
    rows: transitions
      .map((transition, index) => ({ transition, index }))
      .filter(({ transition }) => transition.toStateKey === state.key),
  }))
  const orphaned = transitions
    .map((transition, index) => ({ transition, index }))
    .filter(
      ({ transition }) =>
        !availableStates.some((state) => state.key === transition.toStateKey)
    )

  return (
    <div data-slot="blueprint-editor" className="flex flex-col gap-6">
      <input type="hidden" name="transitions" value={serialized} readOnly />

      {transitions.length === 0 ? (
        <p className="text-fg-muted text-[12.5px]">
          No transitions yet. All state changes stay allowed until the first
          transition is added.
        </p>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-2">
        {grouped.map(({ state, rows }) => (
          <section
            key={state.key}
            data-slot="blueprint-editor-column"
            data-state={state.key}
            aria-label={`Transitions to ${state.label}`}
            className="border-line flex flex-col gap-2 rounded-[14px] border p-3"
          >
            <h3 className="text-fg text-[12.5px] font-medium">
              To {state.label}
            </h3>
            {rows.length === 0 ? (
              <p className="text-fg-muted text-[11.5px]">
                No transitions into this state.
              </p>
            ) : (
              <ul className="text-fg flex flex-col gap-2 text-[11.5px]">
                {rows.map(({ transition, index }) => (
                  <li
                    key={index}
                    data-slot="blueprint-editor-transition-summary"
                  >
                    {transition.fromStateKey === null
                      ? 'Any'
                      : stateLabel(
                          transition.fromStateKey,
                          availableStates
                        )}{' '}
                    → {state.label}
                    {transition.name ? ` · ${transition.name}` : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      {orphaned.length > 0 ? (
        <p className="text-fg-muted text-[11.5px]">
          {orphaned.length} transition{orphaned.length === 1 ? '' : 's'} target
          an unknown state.
        </p>
      ) : null}

      <ProjectsCard className="flex flex-col gap-3">
        <ProjectsSectionHeading title="Transitions" />
        <div className="flex items-center justify-end gap-2">
          <ProjectsButton
            type="button"
            variant="secondary"
            size="sm"
            onClick={addTransition}
          >
            Add transition
          </ProjectsButton>
        </div>

        {transitions.map((transition, index) => (
          <div
            key={index}
            data-slot="blueprint-editor-transition"
            className="border-line flex flex-col gap-3 rounded-[14px] border p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-fg text-[12.5px] font-medium">
                Transition {index + 1}
              </span>
              <ProjectsButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => removeTransition(index)}
              >
                Remove
              </ProjectsButton>
            </div>

            <div className="flex flex-wrap items-end gap-2">
              <div>
                <ProjectsFieldLabel
                  htmlFor={domId('transition', String(index), 'from')}
                >
                  From
                </ProjectsFieldLabel>
                <ProjectsNativeSelect
                  id={domId('transition', String(index), 'from')}
                  aria-label={`Transition ${index + 1} from state`}
                  value={transition.fromStateKey ?? ''}
                  onChange={(event) =>
                    updateTransition(index, {
                      fromStateKey: event.target.value || null,
                    })
                  }
                >
                  <option value="">Any state</option>
                  {availableStates.map((state) => (
                    <option key={state.key} value={state.key}>
                      {state.label}
                    </option>
                  ))}
                </ProjectsNativeSelect>
              </div>
              <div>
                <ProjectsFieldLabel
                  htmlFor={domId('transition', String(index), 'to')}
                >
                  To
                </ProjectsFieldLabel>
                <ProjectsNativeSelect
                  id={domId('transition', String(index), 'to')}
                  aria-label={`Transition ${index + 1} to state`}
                  value={transition.toStateKey}
                  onChange={(event) =>
                    updateTransition(index, { toStateKey: event.target.value })
                  }
                >
                  {availableStates.map((state) => (
                    <option key={state.key} value={state.key}>
                      {state.label}
                    </option>
                  ))}
                </ProjectsNativeSelect>
              </div>
              <div className="min-w-40 flex-1">
                <ProjectsFieldLabel
                  htmlFor={domId('transition', String(index), 'name')}
                >
                  Name
                </ProjectsFieldLabel>
                <ProjectsInput
                  id={domId('transition', String(index), 'name')}
                  aria-label={`Transition ${index + 1} name`}
                  value={transition.name}
                  onChange={(event) =>
                    updateTransition(index, { name: event.target.value })
                  }
                />
              </div>
              <div>
                <ProjectsFieldLabel
                  htmlFor={domId('transition', String(index), 'permission')}
                >
                  Required permission
                </ProjectsFieldLabel>
                <ProjectsNativeSelect
                  id={domId('transition', String(index), 'permission')}
                  aria-label={`Transition ${index + 1} required permission`}
                  value={transition.requiredPermission ?? ''}
                  onChange={(event) =>
                    updateTransition(index, {
                      requiredPermission: event.target.value || null,
                    })
                  }
                >
                  <option value="">No permission</option>
                  {permissionOptions.map((permission) => (
                    <option key={permission} value={permission}>
                      {permission}
                    </option>
                  ))}
                </ProjectsNativeSelect>
              </div>
            </div>

            <fieldset>
              <legend className="text-fg-muted text-[11px] font-medium tracking-wide uppercase">
                Required fields
              </legend>
              {availableFieldKeys.length === 0 ? (
                <p className="text-fg-muted text-[11.5px]">
                  No fields available.
                </p>
              ) : (
                <div className="mt-1 flex flex-wrap gap-3">
                  {availableFieldKeys.map((fieldKey) => {
                    const id = domId(
                      'transition',
                      String(index),
                      'field',
                      fieldKey
                    )
                    return (
                      <label
                        key={fieldKey}
                        htmlFor={id}
                        className="text-fg flex cursor-pointer items-center gap-2 text-[12px]"
                      >
                        <input
                          id={id}
                          type="checkbox"
                          checked={transition.requiredFieldKeys.includes(
                            fieldKey
                          )}
                          onChange={() => toggleRequiredField(index, fieldKey)}
                          className="border-line-strong accent-primary size-4 cursor-pointer rounded"
                        />
                        {fieldKey}
                      </label>
                    )
                  })}
                </div>
              )}
            </fieldset>

            <label
              htmlFor={domId('transition', String(index), 'comment')}
              className="text-fg flex w-fit cursor-pointer items-center gap-2 text-[12px] font-medium"
            >
              <input
                id={domId('transition', String(index), 'comment')}
                type="checkbox"
                checked={transition.requiresComment}
                onChange={(event) =>
                  updateTransition(index, {
                    requiresComment: event.target.checked,
                  })
                }
                className="border-line-strong accent-primary size-4 cursor-pointer rounded"
              />
              Requires comment
            </label>
          </div>
        ))}
      </ProjectsCard>
    </div>
  )
}
