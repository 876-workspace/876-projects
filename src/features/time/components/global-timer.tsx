'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import { Button } from '@/design-system/primitives/button'
import { NativeSelect } from '@/design-system/forms/native-select'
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

type TimerState = RunningTimer | null | undefined
const LONG_RUNNING_SECONDS = 4 * 60 * 60

export function GlobalTimer() {
  const router = useRouter()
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

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (pending) return
        setError(null)
        setIssueTarget(null)
        if (next) {
          setOptions(null)
          setReloading(true)
        }
        setOpen(next)
      }}
    >
      {/* The label cuts off rather than run under a phone's top bar. */}
      <PopoverTrigger
        render={
          <Button variant="outline" size="sm" className="min-w-0 shrink" />
        }
      >
        <span className="truncate">
          {longRunning
            ? 'Timer running for 4+ hours'
            : timer
              ? 'Timer running'
              : 'Time tracker'}
        </span>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-3">
        {error ? <p role="alert">{error}</p> : null}
        {reloading || timer === undefined || (timer === null && !options) ? (
          !error ? (
            <p role="status">Loading timer…</p>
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
          <fieldset disabled={pending} className="space-y-2">
            <label className="block text-sm" htmlFor="global-timer-project">
              Project
            </label>
            <NativeSelect
              id="global-timer-project"
              value={selectedProject}
              onChange={(event) => {
                setIssueTarget(null)
                setProject(event.target.value)
              }}
            >
              {!selectedProject ? (
                <option value="">Choose a project</option>
              ) : null}
              {options.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </NativeSelect>
            {issueTarget ? (
              <p className="text-sm">Issue: {issueTarget.issueIdentifier}</p>
            ) : null}
            <Button
              size="sm"
              disabled={!selectedProject}
              onClick={() => void mutate('start')}
            >
              Start timer
            </Button>
            <p className="text-sm">Log a duration ending now</p>
            <div className="flex flex-wrap gap-1">
              {([15, 30, 60] as const).map((minutes) => (
                <Button
                  key={minutes}
                  size="sm"
                  variant="outline"
                  disabled={!selectedProject}
                  onClick={() => void mutate(minutes)}
                >
                  Log {minutes} min
                </Button>
              ))}
            </div>
          </fieldset>
        ) : (
          <p>No projects available for time tracking.</p>
        )}
      </PopoverContent>
    </Popover>
  )
}
