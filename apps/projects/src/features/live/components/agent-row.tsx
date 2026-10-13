import type { ActiveExecutionSummary } from '@876/projects/contracts'
import { AiBrandIcon } from '@876/ai-branding/react'
import { Terminal } from '@876/ui/icons'
import { cn } from '@876/core/utils'
import { resolveExecutionAttribution } from '@/features/delivery/lib/execution-attribution'
import { isExecutionLive } from '../execution-liveness'
import { formatCompactRelativeTime } from '../relative-time'

export function resolveReasoning(execution: {
  runtimeConfiguration: ActiveExecutionSummary['runtimeConfiguration']
  rawReasoningEffort?: ActiveExecutionSummary['rawReasoningEffort']
  reasoningEffort?: ActiveExecutionSummary['reasoningEffort']
}): { label: string | null; unsupported: boolean } {
  const reasoning = execution.runtimeConfiguration?.options.find(
    (option) => option.semanticKey === 'reasoning.effort'
  )
  const effort =
    reasoning?.canonicalValue ??
    reasoning?.effectiveValue ??
    execution.rawReasoningEffort ??
    execution.reasoningEffort
  if (effort == null || String(effort).trim() === '')
    return {
      label: null,
      unsupported: reasoning?.source === 'unsupported',
    }
  const label = String(effort)
  return {
    label: `${label[0]?.toLocaleUpperCase()}${label.slice(1)}`,
    unsupported: false,
  }
}

const EFFORT_BARS: Record<string, number> = {
  none: 0,
  minimal: 1,
  low: 1,
  medium: 2,
  high: 3,
  xhigh: 3,
  max: 3,
  ultra: 3,
}

export function ReasoningChip({ effort }: { effort: string }) {
  const filled = EFFORT_BARS[effort.toLowerCase()] ?? 1
  const strong = filled >= 3
  return (
    <span
      data-testid="agent-reasoning"
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px]',
        strong ? 'bg-warn-soft text-fg' : 'bg-surface-2 text-fg-muted'
      )}
    >
      <span aria-hidden className="flex items-end gap-[2px]">
        {[1, 2, 3].map((level) => (
          <span
            key={level}
            className={cn(
              'w-[3px] rounded-[1px]',
              level === 1 ? 'h-[5px]' : level === 2 ? 'h-[8px]' : 'h-[11px]',
              level <= filled ? (strong ? 'bg-warn' : 'bg-fg-muted') : 'bg-line'
            )}
          />
        ))}
      </span>
      {effort}
    </span>
  )
}

export function HarnessChip({
  iconKey,
  name,
  state,
  size = 'md',
  label,
}: {
  iconKey: string | null | undefined
  name: string
  state: 'live' | 'queued' | 'idle'
  size?: 'md' | 'sm'
  label?: string
}) {
  const stateLabel =
    state === 'live' ? 'Live' : state === 'queued' ? 'Queued' : 'Last active'
  const text = label ?? `${name} · ${stateLabel}`
  return (
    <span
      role="img"
      aria-label={text}
      title={text}
      className={cn(
        'border-line bg-surface-2 relative inline-flex shrink-0 items-center justify-center rounded-[8px] border',
        size === 'md' ? 'size-7' : 'size-6'
      )}
    >
      {iconKey ? (
        <AiBrandIcon
          iconKey={iconKey}
          name={name}
          size={size === 'md' ? 20 : 16}
        />
      ) : (
        <Terminal aria-hidden className={size === 'md' ? 'size-5' : 'size-4'} />
      )}
      <span
        aria-hidden
        className={cn(
          'ring-surface absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-2',
          state === 'live'
            ? 'bg-good motion-safe:animate-pulse motion-reduce:animate-none'
            : state === 'queued'
              ? 'bg-info'
              : 'bg-fg-subtle'
        )}
      />
    </span>
  )
}

function capitalizeRole(role: string): string {
  const words = role.replace(/-/g, ' ')
  return `${words[0]?.toLocaleUpperCase()}${words.slice(1)}`
}

export function agentChipLabel(
  execution: ActiveExecutionSummary,
  now: number
): string {
  const attribution = resolveExecutionAttribution(execution)
  const reasoning = resolveReasoning(execution)
  const state =
    execution.status === 'queued'
      ? 'Queued'
      : isExecutionLive(execution, now)
        ? 'Live'
        : `Last active ${formatCompactRelativeTime(execution.lastActivityAt, now)}`
  return `${attribution.model.name} · ${attribution.harness.name}${reasoning.label ? ` · ${reasoning.label}` : ''} · ${state}`
}

export function ExecutionHarnessChip({
  execution,
  now,
  size = 'sm',
}: {
  execution: ActiveExecutionSummary
  now: number
  size?: 'md' | 'sm'
}) {
  const attribution = resolveExecutionAttribution(execution)
  const live = isExecutionLive(execution, now)
  const queued = execution.status === 'queued'
  return (
    <HarnessChip
      iconKey={attribution.harness.iconKey}
      name={attribution.harness.name}
      state={live ? 'live' : queued ? 'queued' : 'idle'}
      size={size}
      label={agentChipLabel(execution, now)}
    />
  )
}

// One structured agent row shared by Home and Live Delivery: harness logo
// chip with presence dot, canonical model name, reasoning chip, and
// capitalized role with recency. The harness logo is the only agent logo;
// the harness name survives in the chip tooltip and accessible label.
export function AgentRow({
  execution,
  now,
  density = 'comfortable',
}: {
  execution: ActiveExecutionSummary
  now: number
  density?: 'comfortable' | 'compact'
}) {
  const attribution = resolveExecutionAttribution(execution)
  const { harness, model } = attribution
  const reasoning = resolveReasoning(execution)
  const live = isExecutionLive(execution, now)
  const queued = execution.status === 'queued'
  const roleLabel = capitalizeRole(execution.role)
  const stateLabel = queued ? 'Queued' : live ? 'Live' : 'Last active'
  return (
    <div
      data-testid="agent-identity"
      role="group"
      aria-label={`${model.name}, running via ${harness.name}${reasoning.label ? `, ${reasoning.label} reasoning` : ''}, ${roleLabel}, ${stateLabel}`}
      className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"
    >
      <HarnessChip
        iconKey={harness.iconKey}
        name={harness.name}
        state={live ? 'live' : queued ? 'queued' : 'idle'}
        size={density === 'compact' ? 'sm' : 'md'}
      />
      <span
        data-testid="agent-model-name"
        title={model.name}
        className={cn(
          'text-fg min-w-0 flex-1 basis-24 truncate font-medium',
          density === 'compact' ? 'text-[13px]' : 'text-sm'
        )}
      >
        {model.name}
      </span>
      {reasoning.label ? <ReasoningChip effort={reasoning.label} /> : null}
      <span className="text-fg-muted text-xs whitespace-nowrap">
        {roleLabel} ·{' '}
        <span data-testid="agent-activity-age" suppressHydrationWarning>
          {formatCompactRelativeTime(execution.lastActivityAt, now)}
        </span>
        {queued ? ' · Queued' : ''}
      </span>
    </div>
  )
}
