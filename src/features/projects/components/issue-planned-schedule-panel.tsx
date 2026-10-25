'use client'

import { formatDate } from '@/features/projects/format-date'
import { useRouter } from 'next/navigation'
import { useId, useState } from 'react'

import { issuesClient } from '@/lib/client'
import { issueLinksClient } from '@/lib/client/issue-links'
import { ProjectsRailSection } from '@/design-system/layout/projects-rail'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsFieldLabel } from '@/design-system/primitives/projects-field-label'
import { ProjectsInput } from '@/design-system/primitives/projects-input'

function dateInputValue(timestamp: number | null): string {
  if (timestamp === null) return ''
  return new Date(timestamp * 1000).toISOString().slice(0, 10)
}

function dateTimestamp(value: string): number | null {
  if (!value) return null
  const parsed = Date.parse(`${value}T00:00:00Z`)
  return Number.isNaN(parsed) ? null : Math.floor(parsed / 1000)
}

function compactDate(timestamp: number | null): string | null {
  if (timestamp === null) return null
  return new Date(timestamp * 1000).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

export function IssuePlannedSchedulePanel({
  issueRef,
  canEdit,
  plannedStartDate,
  plannedFinishDate,
  plannedDurationMinutes,
}: {
  issueRef: string
  canEdit: boolean
  plannedStartDate: number | null
  plannedFinishDate: number | null
  plannedDurationMinutes: number | null
}) {
  const router = useRouter()
  const id = useId()
  const [plannedStart, setPlannedStart] = useState(
    dateInputValue(plannedStartDate)
  )
  const [plannedFinish, setPlannedFinish] = useState(
    dateInputValue(plannedFinishDate)
  )
  const [plannedDuration, setPlannedDuration] = useState(
    plannedDurationMinutes === null ? '' : String(plannedDurationMinutes)
  )
  const [savedValues, setSavedValues] = useState({
    plannedStart: dateInputValue(plannedStartDate),
    plannedFinish: dateInputValue(plannedFinishDate),
    plannedDuration:
      plannedDurationMinutes === null ? '' : String(plannedDurationMinutes),
  })
  const [suggestion, setSuggestion] = useState<{
    earliestStart: number | null
    earliestFinish: number | null
    constrainedBy: readonly { identifier: string }[]
  } | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code: string; message: string } | null>(
    null
  )
  const [editing, setEditing] = useState(false)
  const dirty =
    plannedStart !== savedValues.plannedStart ||
    plannedFinish !== savedValues.plannedFinish ||
    plannedDuration !== savedValues.plannedDuration
  const hasSchedule =
    plannedStartDate !== null ||
    plannedFinishDate !== null ||
    plannedDurationMinutes !== null

  async function suggestFromDependencies() {
    if (pending) return
    setPending(true)
    setError(null)
    const result = await issueLinksClient.dependencies.suggestSchedule(issueRef)
    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/schedule-suggestion-unavailable',
          message: 'A schedule suggestion is not available yet.',
        }
      )
      return
    }
    setSuggestion(result.data)
    if (result.data.earliestStart !== null)
      setPlannedStart(dateInputValue(result.data.earliestStart))
    if (result.data.earliestFinish !== null)
      setPlannedFinish(dateInputValue(result.data.earliestFinish))
  }

  async function savePlannedSchedule() {
    if (!dirty || pending) return
    setPending(true)
    setError(null)
    const result = await issuesClient.update(issueRef, {
      plannedStartDate: dateTimestamp(plannedStart),
      plannedFinishDate: dateTimestamp(plannedFinish),
      plannedDurationMinutes:
        plannedDuration === '' ? null : Number(plannedDuration),
    })
    setPending(false)
    if (result.error) {
      setError(result.error)
      return
    }
    setSavedValues({ plannedStart, plannedFinish, plannedDuration })
    router.refresh()
  }

  if (!canEdit && !hasSchedule) return null

  const startLabel = compactDate(plannedStartDate)
  const finishLabel = compactDate(plannedFinishDate)
  const scheduleSummary =
    startLabel && finishLabel
      ? `${startLabel} → ${finishLabel}`
      : startLabel
        ? `Starts ${startLabel}`
        : finishLabel
          ? `Due ${finishLabel}`
          : 'Not scheduled'
  const durationLabel =
    plannedDurationMinutes === null
      ? '—'
      : plannedDurationMinutes % 60 === 0
        ? `${plannedDurationMinutes / 60} h`
        : `${plannedDurationMinutes} min`

  return (
    <ProjectsRailSection title="Schedule" summary={scheduleSummary}>
      <div className="space-y-3">
        <dl className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-3 gap-y-2 text-xs">
          <dt className="text-fg-muted">Start</dt>
          <dd className="text-fg">{formatDate(plannedStartDate)}</dd>
          <dt className="text-fg-muted">Finish</dt>
          <dd className="text-fg">{formatDate(plannedFinishDate)}</dd>
          <dt className="text-fg-muted">Duration</dt>
          <dd className="text-fg">{durationLabel}</dd>
        </dl>
        {canEdit && !editing ? (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="focus-visible:outline-info text-fg-muted hover:text-fg inline-flex h-8 cursor-pointer items-center rounded-md px-1 text-xs focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Edit schedule
          </button>
        ) : null}
        {editing ? (
          <div className="space-y-3">
            {error ? (
              <p role="alert" className="text-bad text-xs">
                {error.message}
              </p>
            ) : null}
            <div className="space-y-1.5">
              <ProjectsFieldLabel htmlFor={`planned-start-${id}`}>
                Start
              </ProjectsFieldLabel>
              <ProjectsInput
                id={`planned-start-${id}`}
                type="date"
                value={plannedStart}
                onChange={(event) => setPlannedStart(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <ProjectsFieldLabel htmlFor={`planned-finish-${id}`}>
                Finish
              </ProjectsFieldLabel>
              <ProjectsInput
                id={`planned-finish-${id}`}
                type="date"
                value={plannedFinish}
                onChange={(event) => setPlannedFinish(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <ProjectsFieldLabel htmlFor={`planned-duration-${id}`}>
                Duration (minutes)
              </ProjectsFieldLabel>
              <ProjectsInput
                id={`planned-duration-${id}`}
                type="number"
                min={0}
                step={1}
                value={plannedDuration}
                onChange={(event) => setPlannedDuration(event.target.value)}
              />
            </div>
            {suggestion ? (
              <p className="text-fg-muted text-xs">
                Suggested: {dateInputValue(suggestion.earliestStart) || '—'} to{' '}
                {dateInputValue(suggestion.earliestFinish) || '—'}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => void suggestFromDependencies()}
                disabled={pending}
                className="focus-visible:outline-info text-fg-muted hover:text-fg inline-flex h-8 cursor-pointer items-center rounded-md px-1 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50"
              >
                Suggest from dependencies
              </button>
              <span className="flex items-center gap-2">
                <ProjectsButton
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setPlannedStart(savedValues.plannedStart)
                    setPlannedFinish(savedValues.plannedFinish)
                    setPlannedDuration(savedValues.plannedDuration)
                    setEditing(false)
                  }}
                >
                  Cancel
                </ProjectsButton>
                {dirty ? (
                  <ProjectsButton
                    type="button"
                    size="sm"
                    onClick={() => void savePlannedSchedule()}
                    disabled={pending}
                  >
                    {pending ? 'Saving…' : 'Save schedule'}
                  </ProjectsButton>
                ) : null}
              </span>
            </div>
          </div>
        ) : null}
      </div>
    </ProjectsRailSection>
  )
}
