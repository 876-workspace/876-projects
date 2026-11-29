'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsSwitch } from '@/design-system/primitives/projects-switch'
import { request } from '@/lib/client/request'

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
    else setSaved(true)
  }

  const locked = !canManage || pending
  const fieldsLocked = locked || !value?.enabled

  return (
    <ProjectsCard>
      <section
        aria-labelledby="team-cycles-heading"
        className="flex flex-col gap-4 p-4"
      >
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
          <ProjectsNotice
            title="Cycle settings could not be loaded"
            description={loadError ?? 'Reload the page to try again.'}
          />
        ) : (
          <>
            {error ? (
              <ProjectsNotice
                title="Cycle settings were not saved"
                description={error}
              />
            ) : null}
            <div className="flex items-center gap-3">
              <ProjectsSwitch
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
                <ProjectsNativeSelect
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
                </ProjectsNativeSelect>
              </label>
              <label className="text-caption flex flex-col gap-1">
                Cooldown between cycles
                <ProjectsNativeSelect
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
                </ProjectsNativeSelect>
              </label>
              <label className="text-caption flex flex-col gap-1">
                Cycles start on
                <ProjectsNativeSelect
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
                </ProjectsNativeSelect>
              </label>
              <label className="text-caption flex flex-col gap-1">
                Timezone (IANA name)
                <input
                  className="border-line bg-surface text-small rounded-md border px-2 py-1.5"
                  value={value.timezone}
                  disabled={fieldsLocked}
                  onChange={(event) => patch({ timezone: event.target.value })}
                />
              </label>
              <label className="text-caption flex flex-col gap-1">
                Upcoming cycles to keep created
                <ProjectsNativeSelect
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
                </ProjectsNativeSelect>
              </label>
            </div>
            <div className="flex items-center gap-3">
              <ProjectsSwitch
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
              <ProjectsSwitch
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
                <ProjectsButton
                  size="sm"
                  disabled={pending}
                  onClick={() => void save()}
                >
                  Save cycle settings
                </ProjectsButton>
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
    </ProjectsCard>
  )
}
