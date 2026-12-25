'use client'

import { useState } from 'react'
import Link from 'next/link'
import { request } from '@/lib/client/request'
import { Card, CardContent } from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'
import { Switch } from '@/design-system/forms/switch'
import { NativeSelect } from '@/design-system/forms/native-select'
import { useDraftGuard } from '@/design-system/adaptive/form/use-draft-guard'
import { ActionButton } from '@/design-system/primitives/action-button'

export type TeamCycleSettingsValue = {
  enabled: boolean
  durationWeeks: number
  cooldownWeeks: number
  startWeekday: number
  timezone: string
  upcomingCount: number
  autoAddActiveIssues: boolean
  rollover: boolean
}

export const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => from + index)

export function TeamCycleSettings({
  teamId,
  initial,
  canManage,
  loadError,
}: {
  teamId: string
  initial: TeamCycleSettingsValue | null
  canManage: boolean
  loadError?: string | null
}) {
  const [value, setValue] = useState<TeamCycleSettingsValue | null>(initial)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [baseline, setBaseline] = useState(initial)
  const unsaved = useDraftGuard(
    JSON.stringify(value) !== JSON.stringify(baseline)
  )

  function patch(next: Partial<TeamCycleSettingsValue>) {
    setValue((previous) => (previous ? { ...previous, ...next } : previous))
    setSaved(false)
  }

  async function save() {
    if (!value) return
    setPending(true)
    setError(null)
    setSaved(false)
    const result = await request<TeamCycleSettingsValue>(
      `/api/teams/${encodeURIComponent(teamId)}/cycle-settings`,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(value),
      }
    )
    setPending(false)
    if (result.error) setError(result.error.message)
    else {
      setBaseline(value)
      setSaved(true)
    }
  }

  const locked = !canManage || pending
  const fieldsLocked = locked || !value?.enabled

  return (
    <Card>
      <CardContent>
        <section
          aria-labelledby="team-cycles-heading"
          className="flex flex-col gap-4 p-4"
        >
          {unsaved.prompt}
          <div>
            <h2
              id="team-cycles-heading"
              className="text-fg text-heading font-medium"
            >
              Cycles
            </h2>
            <p className="text-fg-muted text-caption">
              Run this Team on a repeating cadence. Upcoming cycles are created
              automatically.{' '}
              <Link
                href={`/teams/${encodeURIComponent(teamId)}/cycles`}
                className="underline"
              >
                View Team cycles
              </Link>
            </p>
          </div>
          {loadError || !value ? (
            <Callout
              tone="negative"
              role="alert"
              label="Cycle settings could not be loaded"
            >
              {loadError ?? 'Reload the page to try again.'}
            </Callout>
          ) : (
            <>
              {error ? (
                <Callout
                  tone="negative"
                  role="alert"
                  label="Cycle settings were not saved"
                >
                  {error}
                </Callout>
              ) : null}
              <div className="flex items-center gap-3">
                <Switch
                  aria-label="Enable cycles"
                  checked={value.enabled}
                  disabled={locked}
                  onCheckedChange={(enabled) => patch({ enabled })}
                />
                <span className="text-small">Enable cycles for this Team</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-caption flex flex-col gap-1">
                  Cycle duration
                  <NativeSelect
                    value={value.durationWeeks}
                    disabled={fieldsLocked}
                    onChange={(event) =>
                      patch({ durationWeeks: Number(event.target.value) })
                    }
                  >
                    {range(1, 8).map((weeks) => (
                      <option key={weeks} value={weeks}>
                        {weeks} {weeks === 1 ? 'week' : 'weeks'}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
                <label className="text-caption flex flex-col gap-1">
                  Cooldown between cycles
                  <NativeSelect
                    value={value.cooldownWeeks}
                    disabled={fieldsLocked}
                    onChange={(event) =>
                      patch({ cooldownWeeks: Number(event.target.value) })
                    }
                  >
                    {range(0, 2).map((weeks) => (
                      <option key={weeks} value={weeks}>
                        {weeks} {weeks === 1 ? 'week' : 'weeks'}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
                <label className="text-caption flex flex-col gap-1">
                  Cycles start on
                  <NativeSelect
                    value={value.startWeekday}
                    disabled={fieldsLocked}
                    onChange={(event) =>
                      patch({ startWeekday: Number(event.target.value) })
                    }
                  >
                    {WEEKDAYS.map((day, index) => (
                      <option key={day} value={index}>
                        {day}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
                <label className="text-caption flex flex-col gap-1">
                  Timezone (IANA name)
                  <input
                    className="border-line bg-raised text-small rounded-md border px-2 py-1.5"
                    value={value.timezone}
                    disabled={fieldsLocked}
                    onChange={(event) =>
                      patch({ timezone: event.target.value })
                    }
                  />
                </label>
                <label className="text-caption flex flex-col gap-1">
                  Upcoming cycles to keep created
                  <NativeSelect
                    value={value.upcomingCount}
                    disabled={fieldsLocked}
                    onChange={(event) =>
                      patch({ upcomingCount: Number(event.target.value) })
                    }
                  >
                    {range(1, 6).map((count) => (
                      <option key={count} value={count}>
                        {count}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
              </div>
              <div className="flex items-center gap-3">
                <Switch
                  aria-label="Auto-add active issues"
                  checked={value.autoAddActiveIssues}
                  disabled={fieldsLocked}
                  onCheckedChange={(autoAddActiveIssues) =>
                    patch({ autoAddActiveIssues })
                  }
                />
                <span className="text-small">
                  Automatically add active issues to the current cycle
                </span>
              </div>
              <div className="flex items-center gap-3">
                <Switch
                  aria-label="Roll over unfinished issues"
                  checked={value.rollover}
                  disabled={fieldsLocked}
                  onCheckedChange={(rollover) => patch({ rollover })}
                />
                <span className="text-small">
                  Move unfinished issues to the next cycle when a cycle ends
                </span>
              </div>
              {canManage ? (
                <div className="flex items-center gap-3">
                  <ActionButton
                    size="sm"
                    busy={pending}
                    onClick={() => void save()}
                  >
                    Save cycle settings
                  </ActionButton>
                  {saved ? (
                    <span role="status" className="text-fg-muted text-caption">
                      Saved
                    </span>
                  ) : null}
                </div>
              ) : (
                <p className="text-fg-muted text-caption">
                  Only Team owners can change cycle settings.
                </p>
              )}
            </>
          )}
        </section>
      </CardContent>
    </Card>
  )
}
