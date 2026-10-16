import type { ActiveExecutionSummary } from '@876/projects/contracts'
import { AiBrandIcon } from '@876/ai-branding/react'
import { Sparkles, Terminal } from '@876/ui/icons'
import { cn } from '@876/core/utils'
import { resolveExecutionAttribution } from '@/features/delivery/lib/execution-attribution'
import { isExecutionLive } from '../execution-liveness'
import { formatReasoningEffortLabel } from '../reasoning-label'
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
  return {
    label: formatReasoningEffortLabel(String(effort)),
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
  className,
}: {
  iconKey: string | null | undefined
  name: string
  state: 'live' | 'queued' | 'idle'
  size?: 'md' | 'sm'
  label?: string
  className?: string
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
        size === 'md' ? 'size-7' : 'size-6',
        className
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

/**
 * Truthful runtime label from the §12.3 dimensions. Admission is the
 * strict gate, so a non-admitted state wins over lease liveness; todo
 * degradation is visible but never overrides admission. Null means the
 * row renders its legacy liveness label unchanged.
 */
export function resolveRuntimeState(execution: {
  runtime?: ActiveExecutionSummary['runtime']
}): { label: string | null; detail: string | null } {
  const runtime = execution.runtime
  if (!runtime) return { label: null, detail: null }
  const detail = runtime.admissionReason
  switch (runtime.admission) {
    case 'repair_required':
      return { label: 'Repairing', detail }
    case 'blocked_external':
      return { label: 'Needs action', detail }
    case 'no_signal':
      return { label: 'No signal', detail }
    case 'admitted':
      return runtime.todoSource === 'degraded'
        ? { label: 'Todos degraded', detail: null }
        : { label: null, detail: null }
    default:
      return { label: null, detail: null }
  }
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

// One structured agent row shared by Home and Live Delivery: harness icon,
// exact model name, harness + role + recency metadata, reasoning chip, and
// the executing count. Compact grid by default; at roomier card widths the
// same group lays out as one row. Icon, model, and metadata share the
// flexible middle so long exact names wrap instead of collapsing.
export function AgentRow({
  execution,
  now,
  executingCount,
}: {
  execution: ActiveExecutionSummary
  now: number
  executingCount?: number
}) {
  const attribution = resolveExecutionAttribution(execution)
  const { harness, model } = attribution
  const reasoning = resolveReasoning(execution)
  const live = isExecutionLive(execution, now)
  const queued = execution.status === 'queued'
  const roleLabel = capitalizeRole(execution.role)
  const runtimeState = resolveRuntimeState(execution)
  const stateLabel =
    runtimeState.label ?? (queued ? 'Queued' : live ? 'Live' : 'Last active')
  const activityAge = formatCompactRelativeTime(execution.lastActivityAt, now)
  const meta = `${harness.name} · ${roleLabel} · ${activityAge}${queued ? ' · Queued' : ''}${runtimeState.label ? ` · ${runtimeState.label}` : ''}${runtimeState.detail ? ` (${runtimeState.detail})` : ''}`
  return (
    <div
      data-testid="agent-identity"
      role="group"
      aria-label={`${model.name}, running via ${harness.name}${reasoning.label ? `, ${reasoning.label} reasoning` : ''}, ${roleLabel}, ${stateLabel}${runtimeState.detail ? `, ${runtimeState.detail}` : ''}`}
      className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-0.5 @min-[34rem]:flex @min-[34rem]:flex-wrap @min-[34rem]:gap-y-1"
    >
      <HarnessChip
        iconKey={harness.iconKey}
        name={harness.name}
        state={live ? 'live' : queued ? 'queued' : 'idle'}
        className="row-span-2"
      />
      <span
        data-testid="agent-model-name"
        title={model.name}
        className="text-fg col-start-2 row-start-1 line-clamp-2 min-w-0 text-[13px] font-medium break-words @min-[34rem]:flex-1 @min-[34rem]:basis-24 @min-[34rem]:text-sm"
      >
        {model.name}
      </span>
      <span
        data-testid="agent-meta"
        title={meta}
        className="text-fg-muted col-start-2 row-start-2 min-w-0 truncate text-xs"
      >
        {harness.name} · {roleLabel} ·{' '}
        <span data-testid="agent-activity-age" suppressHydrationWarning>
          {activityAge}
        </span>
        {queued ? ' · Queued' : ''}
        {runtimeState.label ? (
          <span data-testid="agent-runtime-state">
            {' '}
            · {runtimeState.label}
            {runtimeState.detail ? ` (${runtimeState.detail})` : ''}
          </span>
        ) : null}
      </span>
      {reasoning.label ? (
        <span className="col-start-3 row-start-2 justify-self-end">
          <ReasoningChip effort={reasoning.label} />
        </span>
      ) : null}
      {executingCount != null ? (
        <span
          data-testid="agent-count"
          aria-label={`${executingCount} executing`}
          title={`${executingCount} executing`}
          className="text-fg-muted col-start-3 row-start-1 inline-flex items-center gap-1 self-start justify-self-end text-xs @min-[34rem]:self-center"
        >
          <Sparkles aria-hidden className="size-3.5" />
          {executingCount}
        </span>
      ) : null}
    </div>
  )
}
