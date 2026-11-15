import type { Machine } from '@876/projects/contracts'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { cn } from '@/lib/utils'
import { FleetBadge, type FleetTone } from './fleet-badge'
import {
  capacityView,
  diskView,
  formatGiB,
  machineStateLabel,
} from './fleet-model'

function Bar({
  label,
  percent,
  tone,
  detail,
}: {
  label: string
  percent: number | null
  tone: FleetTone
  detail: string
}) {
  return (
    <div className="min-w-0 space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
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
        className="bg-surface-2 h-2 overflow-hidden rounded-full"
      >
        <div
          className={cn(
            'h-full rounded-full',
            tone === 'bad' ? 'bg-bad' : tone === 'warn' ? 'bg-warn' : 'bg-info'
          )}
          style={{ width: `${percent ?? 0}%` }}
        />
      </div>
    </div>
  )
}

/** One machine: what it is, how much room it has, and what it has learned it cannot do. */
export function MachineCard({
  machine,
  children,
}: {
  machine: Machine
  children?: React.ReactNode
}) {
  const state = machineStateLabel(machine)
  const capacity = capacityView(machine)
  const disk = diskView(machine)
  const facts = machine.facts
  const specs = [
    machine.role === 'interactive' ? 'Interactive' : 'Agents',
    facts ? `${facts.os} ${facts.arch}` : null,
    facts ? `${facts.cpuCount} cores` : null,
    formatGiB(facts?.totalMemoryBytes ?? capacity.totalBytes),
  ].filter((part): part is string => part !== null && part !== 'Unknown')
  const memoryDetail =
    capacity.usedPercent === null
      ? 'No reading'
      : `${formatGiB(capacity.availableBytes)} free of ${formatGiB(capacity.totalBytes)}`
  return (
    <ProjectsCard>
      <article
        aria-label={`Machine ${machine.label}`}
        data-testid="machine-card"
        data-state={state.toLowerCase()}
        className="@container min-w-0 space-y-4"
      >
        <header className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-fg min-w-0 truncate text-base font-semibold">
            {machine.label}
          </h2>
          <FleetBadge
            tone={
              state === 'Offline'
                ? 'neutral'
                : state === 'Draining'
                  ? 'warn'
                  : 'good'
            }
            live={state === 'Online'}
            dot={state !== 'Online'}
          >
            {state}
          </FleetBadge>
          <p className="text-fg-muted w-full text-xs">{specs.join(' · ')}</p>
        </header>
        <div className="grid gap-3 @min-[28rem]:grid-cols-2">
          <Bar
            label="Memory"
            percent={capacity.usedPercent}
            tone={capacity.pressureLabel === 'High' ? 'bad' : 'info'}
            detail={memoryDetail}
          />
          <Bar
            label="Disk"
            percent={disk.usedPercent}
            tone={disk.alert ? 'bad' : 'info'}
            detail={
              disk.usedPercent === null
                ? 'No reading'
                : `${disk.usedPercent}% used`
            }
          />
        </div>
        <p className="text-fg-muted text-xs">
          Pressure{' '}
          <span
            className={cn(
              'font-medium',
              capacity.pressureLabel === 'High' ? 'text-bad' : 'text-fg'
            )}
          >
            {capacity.pressureLabel}
          </span>
          {machine.snapshot && machine.snapshot.queuedCount > 0
            ? ` · ${machine.snapshot.queuedCount} waiting for capacity`
            : ''}
        </p>
        {machine.learnedLimits.length ? (
          <section aria-label="Learned limits" className="space-y-1">
            <h3 className="text-fg-muted text-xs font-medium">
              Learned limits
            </h3>
            <ul className="text-fg space-y-0.5 text-xs">
              {machine.learnedLimits.map((limit) => (
                <li key={limit} className="break-words">
                  {limit}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {children}
      </article>
    </ProjectsCard>
  )
}
