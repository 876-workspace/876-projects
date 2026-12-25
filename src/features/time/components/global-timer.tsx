'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import { ActionButton } from '@/design-system/primitives/action-button'
import { Clock } from '@/components/ui/icons'
import { Overlay } from '@/design-system/adaptive/overlay/overlay'
import { useIsCompact } from '@/design-system/adaptive/environment/use-size-class'
import { Button } from '@/design-system/primitives/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/design-system/overlays/popover'
import { timeClient } from '@/lib/client/time'
import type { TimeEntryProjectOption } from '@/types/time'

import {
  OPEN_ISSUE_TIMER,
  type IssueTimerTarget,
} from './issue-timer-trigger.js'
import { TimerControl, type RunningTimer } from '../ui/timer-control.js'
import { Spinner } from '@/components/ui/components/spinner'
import { RecordSelect } from '@/features/pickers/record-select'

type TimerState = RunningTimer | null | undefined
const LONG_RUNNING_SECONDS = 4 * 60 * 60

export function GlobalTimer() {
  const router = useRouter()
  const compact = useIsCompact()
  const anchor = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [timer, setTimer] = useState<TimerState>(undefined)
  const [options, setOptions] = useState<TimeEntryProjectOption[] | null>(null)
  const [project, setProject] = useState('')
  const [issueTarget, setIssueTarget] = useState<IssueTimerTarget | null>(null)
  const [pending, setPending] = useState(false)
  const [reloading, setReloading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [remindFor, setRemindFor] = useState<number | null>(null)
  const startedAt = timer?.startedAt
  const longRunning = startedAt !== undefined && remindFor === startedAt
  const selectedProject =
    options?.find(({ id }) => id === (issueTarget?.projectId ?? project))?.id ??
    (issueTarget ? '' : (options?.[0]?.id ?? ''))

  useEffect(() => {
    function showIssueTimer(event: Event) {
      if (pending) return
      setIssueTarget((event as CustomEvent<IssueTimerTarget>).detail)
      setError(null)
      if (!open) {
        setOptions(null)
        setReloading(true)
        setOpen(true)
      }
    }
    window.addEventListener(OPEN_ISSUE_TIMER, showIssueTimer)
    return () => window.removeEventListener(OPEN_ISSUE_TIMER, showIssueTimer)
  }, [open, pending])

  useEffect(() => {
    let active = true
    const read = async () => {
      const current = await timeClient.currentTimer()
      if (!active) return
      if (current.error) {
        setTimer(undefined)
        setError(current.error.message)
        return
      }
      const startedAt = current.data?.startedAt
      setTimer(startedAt == null ? null : { startedAt })
      if (!open || startedAt != null) return
      const choices = await timeClient.projects()
      if (!active) return
      if (choices.error) setError(choices.error.message)
      else setOptions(choices.data ?? [])
    }
    void read()
      .catch(() => {
        if (active) setError('The timer could not be loaded.')
      })
      .finally(() => {
        if (active) setReloading(false)
      })
    return () => {
      active = false
    }
  }, [open])

  useEffect(() => {
    if (startedAt == null) return
    const waitMs = Math.max(
      0,
      (Math.min(startedAt, Math.floor(Date.now() / 1000)) +
        LONG_RUNNING_SECONDS) *
        1000 -
        Date.now()
    )
    const handle = window.setTimeout(() => setRemindFor(startedAt), waitMs)
    return () => window.clearTimeout(handle)
  }, [startedAt])

  async function mutate(action: 'start' | 'stop' | 'discard' | 15 | 30 | 60) {
    if (pending) return
    if ((action === 'start' || typeof action === 'number') && !selectedProject)
      return
    setPending(true)
    setError(null)
    try {
      if (action === 'start') {
        const result = await timeClient.startTimer({
          projectId: selectedProject,
          ...(issueTarget ? { issueId: issueTarget.issueId } : {}),
        })
        if (result.error || result.data?.started.startedAt == null) {
          setError(result.error?.message ?? 'The timer could not be started.')
          return
        }
        setTimer({ startedAt: result.data.started.startedAt })
      } else if (typeof action === 'number') {
        const endedAt = Math.floor(Date.now() / 1000)
        const result = await timeClient.createEntry({
          projectId: selectedProject,
          ...(issueTarget ? { issueId: issueTarget.issueId } : {}),
          startedAt: endedAt - action * 60,
          endedAt,
        })
        if (result.error) {
          setError(result.error.message)
          return
        }
        toast.success(`Logged ${action} minutes.`)
        setOpen(false)
      } else {
        const result = await (action === 'stop'
          ? timeClient.stopTimer()
          : timeClient.discardTimer())
        if (result.error) {
          setError(result.error.message)
          return
        }
        setTimer(null)
        setOpen(false)
      }
      router.refresh()
    } catch {
      setError('The timer could not be updated.')
    } finally {
      setPending(false)
    }
  }

  function change(next: boolean) {
    if (pending) return
    setError(null)
    setIssueTarget(null)
    if (next) {
      setOptions(null)
      setReloading(true)
    }
    setOpen(next)
  }

  const label = longRunning
    ? 'Timer running for 4+ hours'
    : timer
      ? 'Timer running'
      : 'Time tracker'
  const panel = (
    <>
      {error ? <p role="alert">{error}</p> : null}
      {reloading || timer === undefined || (timer === null && !options) ? (
        !error ? (
          <p>
            <Spinner aria-label="Loading timer" />
          </p>
        ) : null
      ) : timer ? (
        <fieldset disabled={pending}>
          <TimerControl
            variant="bar"
            timer={timer}
            onStart={() => undefined}
            onStop={() => void mutate('stop')}
            onDiscard={() => void mutate('discard')}
          />
        </fieldset>
      ) : options?.length ? (
        <div className="space-y-2">
          <label className="block text-sm" htmlFor="global-timer-project">
            Project
          </label>
          <RecordSelect
            kind="project"
            id="global-timer-project"
            disabled={pending}
            value={selectedProject}
            onValueChange={(next) => {
              setIssueTarget(null)
              setProject(next)
            }}
            options={options.map((item) => ({
              value: item.id,
              name: item.name,
            }))}
            placeholder="Choose a project"
          />
          {issueTarget ? (
            <p className="text-sm">Issue: {issueTarget.issueIdentifier}</p>
          ) : null}
          <ActionButton
            size="sm"
            busy={pending}
            disabled={!selectedProject}
            onClick={() => void mutate('start')}
          >
            Start timer
          </ActionButton>
          <p className="text-sm">Log a duration ending now</p>
          <div className="flex flex-wrap gap-1">
            {([15, 30, 60] as const).map((minutes) => (
              <ActionButton
                busy={pending}
                key={minutes}
                size="sm"
                variant="outline"
                disabled={!selectedProject}
                onClick={() => void mutate(minutes)}
              >
                Log {minutes} min
              </ActionButton>
            ))}
          </div>
        </div>
      ) : (
        <p>No projects available for time tracking.</p>
      )}
    </>
  )

  // On a phone this is one item of the top bar's capsule, there only while a
  // timer runs, and it opens a sheet. More and an Issue open the same sheet.
  if (compact)
    return (
      <>
        {timer ? (
          <button
            ref={anchor}
            type="button"
            aria-label={label}
            aria-haspopup="dialog"
            aria-expanded={open}
            data-slot="topbar-timer"
            data-long={longRunning ? '' : undefined}
            className="ds-topbar-button ds-topbar-timer"
            onClick={() => change(true)}
          >
            <Clock aria-hidden="true" className="size-5" />
          </button>
        ) : null}
        <Overlay
          id="time.tracker"
          intent="picker"
          title="Time tracker"
          open={open}
          onOpenChange={change}
          anchor={anchor}
        >
          <div className="space-y-3">{panel}</div>
        </Overlay>
      </>
    )

  return (
    <Popover open={open} onOpenChange={change}>
      <PopoverTrigger render={<Button variant="outline" size="sm" />}>
        {label}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-3">
        {panel}
      </PopoverContent>
    </Popover>
  )
}
