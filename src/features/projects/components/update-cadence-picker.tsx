'use client'

import { useState } from 'react'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { request } from '@/lib/client/request'

export type UpdateCadenceValue = 'off' | 'weekly' | 'biweekly' | 'monthly'

export type CadenceStateSummary = {
  status: 'off' | 'on-schedule' | 'due-soon' | 'overdue'
  nextDueAt: number | null
  lastPublishedAt: number | null
  overdueDays: number
}

export const UPDATE_CADENCE_OPTIONS: ReadonlyArray<{
  value: UpdateCadenceValue
  label: string
  intervalText: string
}> = [
  { value: 'off', label: 'Off', intervalText: 'No reminders' },
  { value: 'weekly', label: 'Weekly', intervalText: 'Every 7 days' },
  { value: 'biweekly', label: 'Biweekly', intervalText: 'Every 14 days' },
  { value: 'monthly', label: 'Monthly', intervalText: 'Every 30 days' },
]

export function formatCadenceBadge(
  cadence: UpdateCadenceValue,
  state?: CadenceStateSummary
): {
  glyph: string
  statusText: string
} {
  if (cadence === 'off' || state?.status === 'off') {
    return { glyph: '○', statusText: 'Cadence off' }
  }
  if (!state) {
    const option = UPDATE_CADENCE_OPTIONS.find((item) => item.value === cadence)
    return {
      glyph: '●',
      statusText: `${option?.label ?? cadence} (${option?.intervalText ?? ''})`,
    }
  }
  switch (state.status) {
    case 'overdue':
      return {
        glyph: '!',
        statusText: `Update overdue (${state.overdueDays}d)`,
      }
    case 'due-soon':
      return {
        glyph: '◐',
        statusText: 'Update due soon',
      }
    case 'on-schedule':
      return {
        glyph: '✓',
        statusText: 'On schedule',
      }
    default:
      return {
        glyph: '○',
        statusText: 'Cadence off',
      }
  }
}

export function UpdateCadencePicker({
  subjectType,
  subjectId,
  cadence,
  cadenceState,
  canEdit = false,
  onChange,
}: {
  subjectType: 'project' | 'initiative'
  subjectId: string
  cadence: UpdateCadenceValue
  cadenceState?: CadenceStateSummary
  canEdit?: boolean
  onChange?: (nextCadence: UpdateCadenceValue) => Promise<void> | void
}) {
  const [selected, setSelected] = useState<UpdateCadenceValue>(cadence)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const badge = formatCadenceBadge(selected, cadenceState)
  const endpoint =
    subjectType === 'project'
      ? `/api/projects/${encodeURIComponent(subjectId)}`
      : `/api/initiatives/${encodeURIComponent(subjectId)}`

  async function handleSelect(nextCadence: UpdateCadenceValue) {
    setSelected(nextCadence)
    if (!canEdit || pending) return
    setPending(true)
    setError(null)
    try {
      if (onChange) {
        await onChange(nextCadence)
      } else {
        const result = await request<unknown>(endpoint, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ updateCadence: nextCadence }),
        })
        if (result.error) {
          setError(result.error.message)
        }
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Update cadence could not be saved.'
      )
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-fg text-caption font-medium">Update cadence</span>
        <span
          className="rounded-control border-line bg-surface-muted text-fg inline-flex min-h-11 items-center gap-1.5 border px-3 py-1.5 text-caption font-medium"
          aria-label="Update cadence status"
        >
          <span aria-hidden="true">{badge.glyph}</span>
          <span>{badge.statusText}</span>
        </span>
      </div>

      {error ? (
        <ProjectsNotice
          title="Cadence update failed"
          description={error}
        />
      ) : null}

      {canEdit ? (
        <div
          role="group"
          aria-label="Select update cadence"
          className="flex flex-wrap items-center gap-2"
        >
          {UPDATE_CADENCE_OPTIONS.map((option) => {
            const isActive = selected === option.value
            return (
              <ProjectsButton
                key={option.value}
                type="button"
                variant={isActive ? 'primary' : 'secondary'}
                aria-pressed={isActive}
                disabled={pending}
                className="min-h-11 min-w-11 px-3"
                onClick={() => void handleSelect(option.value)}
              >
                {option.label} ({option.intervalText})
              </ProjectsButton>
            )
          })}
        </div>
      ) : (
        <p className="text-fg-muted text-caption">
          {
            UPDATE_CADENCE_OPTIONS.find((item) => item.value === selected)
              ?.label
          }{' '}
          ·{' '}
          {
            UPDATE_CADENCE_OPTIONS.find((item) => item.value === selected)
              ?.intervalText
          }
        </p>
      )}
    </div>
  )
}
