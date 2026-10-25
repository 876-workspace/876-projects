import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import { Terminal } from '@/components/ui/icons'
import type { ReactNode } from 'react'
import { isGenericAgentName } from './identity'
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

/**
 * Report marker for an ended agent: "Report" when it filed one (final reads
 * as good, partial as neutral), "No report" when a delegated worker ended
 * without one. Unknown (`undefined`) shows nothing.
 */
export function ReportMarker({ execution }: { execution: PresenceExecution }) {
  if (execution.state !== 'ended' || execution.report === undefined) return null
  const { report } = execution
  if (report === null) {
    if (execution.depth < 1) return null
    return (
      <span
        data-testid="agent-report"
        data-report="missing"
        title="This worker ended without filing an Execution Report"
        className="bg-warn-soft text-fg text-tiny inline-flex shrink-0 items-center rounded-full px-2 py-0.5"
      >
        No report
      </span>
    )
  }
  const final = report.status === 'final'
  return (
    <span
      data-testid="agent-report"
      data-report={final ? 'final' : 'partial'}
      title={report.title}
      className={cn(
        'text-tiny inline-flex shrink-0 items-center rounded-full px-2 py-0.5',
        final ? 'bg-good-soft text-fg' : 'bg-surface-2 text-fg-muted'
      )}
    >
      Report
    </span>
  )
}

function capitalizeRole(role: string): string {
  const words = role.replace(/-/g, ' ')
  return `${words[0]?.toLocaleUpperCase()}${words.slice(1)}`
}

/** Secondary line parts: model, harness, role. Never raw ids. */
export function agentMetaParts(execution: PresenceExecution): string[] {
  return [
    execution.modelName,
    execution.harnessName,
    execution.role && !isGenericAgentName(execution.role)
      ? capitalizeRole(execution.role)
      : null,
  ].filter((part): part is string => Boolean(part))
}

export function agentChipLabel(
  execution: PresenceExecution,
  now: number
): string {
  const state = execution.live
    ? 'Live'
    : `Last active ${formatCompactRelativeTime(execution.lastActivityAt, now)}`
  return [
    execution.title,
    execution.modelName,
    execution.harnessName,
    execution.reasoning,
    state,
  ]
    .filter(Boolean)
    .join(' · ')
}

function BrandTile({
  iconKey,
  name,
  px,
  className,
}: {
  iconKey: string | null | undefined
  name: string
  px: 14 | 16 | 20
  className?: string
}) {
  return iconKey ? (
    <AiBrandIcon
      iconKey={iconKey}
      name={name}
      size={px}
      className={className}
    />
  ) : (
    <Terminal aria-hidden className={px === 20 ? 'size-5' : 'size-4'} />
  )
}

/**
 * Model/provider mark as the main avatar, a small harness badge, and the
 * live dot. Falls back to the harness mark when the model brand is unknown.
 */
export function AgentAvatar({
  execution,
  size = 'md',
  label,
}: {
  execution: PresenceExecution
  size?: 'md' | 'sm'
  label?: string
}) {
  const main = execution.modelIconKey ?? execution.harnessIconKey
  const showBadge = Boolean(execution.modelIconKey && execution.harnessIconKey)
  const text =
    label ??
    [execution.modelName, execution.harnessName].filter(Boolean).join(' · ')
  return (
    <span
      role="img"
      aria-label={text}
      title={text}
      className={cn(
        'border-line bg-surface-2 relative inline-flex shrink-0 items-center justify-center rounded-[10px] border',
        size === 'md' ? 'size-9' : 'size-7'
      )}
    >
      <BrandTile
        iconKey={main}
        name={execution.modelName ?? execution.harnessName}
        px={size === 'md' ? 20 : 16}
      />
      {showBadge ? (
        <span
          aria-hidden
          className="border-line bg-card absolute -right-1 -bottom-1 inline-flex size-4 items-center justify-center rounded-full border"
        >
          <AiBrandIcon
            iconKey={execution.harnessIconKey}
            name={execution.harnessName}
            size={14}
            className="size-2.5"
          />
        </span>
      ) : null}
      <span
        aria-hidden
        className="absolute -top-0.5 -right-0.5 inline-flex size-2.5"
      >
        {execution.live ? <span className="live-delivery-ping" /> : null}
        <span
          className={cn(
            'ring-card relative size-2.5 rounded-full ring-2',
            execution.live ? 'bg-good' : 'bg-fg-subtle'
          )}
        />
      </span>
    </span>
  )
}

/** One agent: avatar, assignment title, and model · harness · role + effort. */
export function AgentRow({
  execution,
  now,
  size = 'md',
  trailing,
  titleNode,
}: {
  execution: PresenceExecution
  now: number
  size?: 'md' | 'sm'
  trailing?: ReactNode
  /** Replaces the plain title text, e.g. a link; keep it a single line. */
  titleNode?: ReactNode
}) {
  const meta = agentMetaParts(execution).join(' · ')
  return (
    <div
      data-testid="agent-identity"
      role="group"
      aria-label={agentChipLabel(execution, now)}
      className="flex min-w-0 items-start gap-3"
    >
      <AgentAvatar execution={execution} size={size} />
      <div className="min-w-0 flex-1">
        <p
          data-testid="agent-title"
          title={execution.title}
          className={cn(
            'text-fg line-clamp-2 font-medium break-words',
            size === 'md' ? 'text-base leading-6' : 'text-sm'
          )}
        >
          {titleNode ?? execution.title}
        </p>
        <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span
            data-testid="agent-meta"
            title={meta}
            className="text-fg-muted min-w-0 text-xs"
          >
            {meta}
          </span>
          {execution.reasoning ? (
            <ReasoningChip effort={execution.reasoning} />
          ) : null}
          <ReportMarker execution={execution} />
        </div>
      </div>
      {trailing}
    </div>
  )
}

/** The agent's current task with an animated live indicator. */
export function CurrentTaskLine({
  text,
  live,
}: {
  text: string | null
  live: boolean
}) {
  if (!text) return null
  return (
    <p
      data-testid="agent-current-task"
      title={text}
      className={cn(
        'text-fg-muted flex min-w-0 items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs',
        live ? 'bg-good-soft live-delivery-sheen' : 'bg-surface-2'
      )}
    >
      <span
        aria-hidden
        className={cn(
          'size-1.5 shrink-0 rounded-full',
          live
            ? 'bg-good motion-safe:animate-pulse motion-reduce:animate-none'
            : 'bg-fg-subtle'
        )}
      />
      <span className="min-w-0 truncate">{text}</span>
    </p>
  )
}
