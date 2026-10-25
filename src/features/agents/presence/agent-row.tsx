import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import { Sparkles, Terminal } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import { formatCompactRelativeTime } from '@/features/agents/polling/relative-time'
import type { PresenceExecution } from './types'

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
        'text-tiny inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5',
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

const chipState = (execution: PresenceExecution) =>
  execution.live ? 'live' : 'idle'

/** Model line; falls back to the harness when the model is not reported. */
const displayName = (execution: PresenceExecution) =>
  execution.modelName ?? execution.harnessName

export function agentChipLabel(
  execution: PresenceExecution,
  now: number
): string {
  const state = execution.live
    ? 'Live'
    : `Last active ${formatCompactRelativeTime(execution.lastActivityAt, now)}`
  return [
    execution.modelName,
    execution.harnessName,
    execution.reasoning,
    state,
  ]
    .filter(Boolean)
    .join(' · ')
}

export function ExecutionHarnessChip({
  execution,
  now,
  size = 'sm',
}: {
  execution: PresenceExecution
  now: number
  size?: 'md' | 'sm'
}) {
  return (
    <HarnessChip
      iconKey={execution.harnessIconKey}
      name={execution.harnessName}
      state={chipState(execution)}
      size={size}
      label={agentChipLabel(execution, now)}
    />
  )
}

// One structured agent row: harness icon, model name, harness + role +
// recency metadata, reasoning chip, and the executing count.
export function AgentRow({
  execution,
  now,
  executingCount,
}: {
  execution: PresenceExecution
  now: number
  executingCount?: number
}) {
  const name = displayName(execution)
  const roleLabel = execution.role ? capitalizeRole(execution.role) : null
  const stateLabel = execution.live ? 'Live' : 'Last active'
  const activityAge = formatCompactRelativeTime(execution.lastActivityAt, now)
  const meta = [execution.harnessName, roleLabel, activityAge]
    .filter(Boolean)
    .join(' · ')
  return (
    <div
      data-testid="agent-identity"
      role="group"
      aria-label={`${name}, running via ${execution.harnessName}${execution.reasoning ? `, ${execution.reasoning} reasoning` : ''}${roleLabel ? `, ${roleLabel}` : ''}, ${stateLabel}`}
      className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-0.5 @min-[34rem]:flex @min-[34rem]:flex-wrap @min-[34rem]:gap-y-1"
    >
      <HarnessChip
        iconKey={execution.harnessIconKey}
        name={execution.harnessName}
        state={chipState(execution)}
        className="row-span-2"
      />
      <span
        data-testid="agent-model-name"
        title={name}
        className="text-fg text-small col-start-2 row-start-1 line-clamp-2 min-w-0 font-medium break-words @min-[34rem]:flex-1 @min-[34rem]:basis-24 @min-[34rem]:text-sm"
      >
        {name}
      </span>
      <span
        data-testid="agent-meta"
        title={meta}
        className="text-fg-muted col-start-2 row-start-2 min-w-0 truncate text-xs"
      >
        {execution.harnessName}
        {roleLabel ? ` · ${roleLabel}` : ''} ·{' '}
        <span data-testid="agent-activity-age" suppressHydrationWarning>
          {activityAge}
        </span>
      </span>
      {execution.reasoning ? (
        <span className="col-start-3 row-start-2 justify-self-end">
          <ReasoningChip effort={execution.reasoning} />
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
