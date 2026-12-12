import type { Machine } from '@876/projects/contracts'
import { HarnessMark } from '@/features/agents/presence/harness-mark'
import { resolvePresenceIdentity } from '@/features/agents/presence/identity'
import { cn } from '@/lib/utils'
import { FleetBadge, type FleetTone } from './fleet-badge'
import { capacityView, diskView, formatGiB, formatMb } from './fleet-model'
import {
  installedToolTooltip,
  MACHINE_STATE_LABEL,
  type MachineLoad,
  type MachineState,
} from './fleet-view-model'
import { machineMeters } from './machine-model'
import { usedTone } from './usage-model'
import { Card, CardContent } from '@/design-system/data/card'

const STATE_TONE: Record<MachineState, FleetTone> = {
  online: 'good',
  degraded: 'warn',
  'at-capacity': 'warn',
  draining: 'warn',
  stale: 'warn',
  offline: 'neutral',
}

function Bar({
  label,
  percent,
  detail,
}: {
  label: string
  percent: number | null
  detail: string
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="text-caption flex items-baseline justify-between gap-2">
        <span className="text-fg-muted">{label}</span>
        <span className="text-fg tabular-nums">{detail}</span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent ?? undefined}
        aria-valuetext={detail}
        data-tone={usedTone(percent)}
        className="ds-meter h-2"
      >
        <div
          className="h-full rounded-(--console-radius-pill) bg-(--tone)"
          style={{ width: `${percent ?? 0}%` }}
        />
      </div>
    </div>
  )
}

/**
 * One machine: its state and why, how full its CPU, memory and disk are, what
 * it is running, and the rest (tools, limits, queue, locks, cleanup, stats)
 * behind Details.
 */
export function MachineCard({
  machine,
  state,
  reason,
  load,
  details,
  children,
}: {
  machine: Machine
  state: MachineState
  /** Why the machine is in its state, in plain words. */
  reason: string
  load: MachineLoad
  /** Rare sections shown under Details. */
  details?: React.ReactNode
  children?: React.ReactNode
}) {
  const capacity = capacityView(machine)
  const disk = diskView(machine)
  const meters = machineMeters(machine, load)
  const facts = machine.facts
  const installedTools = facts?.installedTools ?? []
  const specs = [
    machine.role === 'interactive' ? 'Interactive' : 'Agents',
    facts ? `${facts.os} ${facts.arch}` : null,
    facts ? `${facts.cpuCount} cores` : null,
    formatGiB(facts?.totalMemoryBytes ?? capacity.totalBytes),
  ].filter((part): part is string => part !== null && part !== 'Unknown')
  const work = [
    `Running ${load.running}`,
    `Waiting ${load.waiting}`,
    `Reserved ${load.reservedMb > 0 ? formatMb(load.reservedMb) : 'none'}`,
  ].join(' · ')
  return (
    <Card className="h-full">
      <CardContent>
        <article
          aria-label={`Machine ${machine.label}`}
          data-testid="machine-card"
          data-state={state}
          className="@container min-w-0 space-y-4"
        >
          <header className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="text-fg text-heading min-w-0 truncate">
              {machine.label}
            </h2>
            <FleetBadge
              tone={STATE_TONE[state]}
              live={state === 'online'}
              dot={state !== 'online'}
            >
              {MACHINE_STATE_LABEL[state]}
            </FleetBadge>
            <p
              data-testid="machine-reason"
              className="text-fg text-small min-w-0"
            >
              {reason}
            </p>
            <p className="text-fg-muted text-caption w-full">
              {specs.join(' · ')}
            </p>
          </header>
          <div className="grid gap-3 @min-[28rem]:grid-cols-3">
            <Bar
              label="CPU"
              percent={meters.cpu}
              detail={meters.cpu === null ? 'No reading' : `${meters.cpu}%`}
            />
            <Bar
              label="Memory"
              percent={meters.memory}
              detail={
                meters.memory === null
                  ? 'No reading'
                  : `${meters.memory}% · ${formatGiB(capacity.availableBytes)} free`
              }
            />
            <Bar
              label="Disk"
              percent={meters.disk}
              detail={meters.disk === null ? 'No reading' : `${meters.disk}%`}
            />
          </div>
          <p
            data-testid="machine-work"
            className="text-fg-muted text-caption tabular-nums"
          >
            {work}
          </p>
          {children}
          <details data-testid="machine-details" className="space-y-3">
            <summary className="text-fg-muted text-small cursor-pointer py-1">
              Details
            </summary>
            <div className="space-y-3 pt-1">
              <p className="text-fg-muted text-caption">
                Pressure{' '}
                <span
                  className={cn(
                    'font-medium',
                    capacity.pressureLabel === 'High' ? 'text-bad' : 'text-fg'
                  )}
                >
                  {capacity.pressureLabel}
                </span>
                {disk.freeBytes !== null
                  ? ` · ${formatGiB(disk.freeBytes)} disk free`
                  : ''}
                {machine.snapshot && machine.snapshot.queuedCount > 0
                  ? ` · ${machine.snapshot.queuedCount} waiting for capacity`
                  : ''}
              </p>
              {installedTools.length > 0 ? (
                <section
                  aria-label={`Tools on ${machine.label}`}
                  data-testid="machine-tools"
                  className="flex flex-wrap items-center gap-2"
                >
                  <h3 className="text-fg-muted text-caption font-medium">
                    Tools
                  </h3>
                  <ul className="flex flex-wrap items-center gap-2">
                    {installedTools.map((tool) => {
                      const identity = resolvePresenceIdentity({
                        harness: tool.harnessKey,
                      })
                      const tooltip = installedToolTooltip(
                        tool,
                        identity.harnessName
                      )
                      return (
                        <li
                          key={`${tool.harnessKey}:${tool.binary}:${tool.path}`}
                          data-testid="machine-tool"
                          className="inline-flex items-center"
                        >
                          <HarnessMark
                            iconKey={identity.harnessIconKey}
                            name={tooltip}
                            size={16}
                          />
                        </li>
                      )
                    })}
                  </ul>
                </section>
              ) : null}
              {machine.learnedLimits.length ? (
                <section aria-label="Learned limits" className="space-y-1">
                  <h3 className="text-fg-muted text-caption font-medium">
                    Learned limits
                  </h3>
                  <ul className="text-fg text-caption space-y-0.5">
                    {machine.learnedLimits.map((limit) => (
                      <li key={limit} className="break-words">
                        {limit}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              {details}
            </div>
          </details>
        </article>
      </CardContent>
    </Card>
  )
}
