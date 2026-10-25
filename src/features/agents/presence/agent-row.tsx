import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import { Terminal } from '@/components/ui/icons'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { formatCompactRelativeTime } from '@/features/agents/polling/relative-time'
import type { PresenceExecution } from './types'
import {
  formatReasoningEffortLabel,
  reasoningEffortFraction,
  reasoningEffortOrdinal,
} from './reasoning-label'

const RING = 2 * Math.PI * 5

/**
 * Reasoning effort as a small ring that fills with the level, plus its word.
 * Any level works: known ones fill proportionally, unknown ones draw a dashed
 * ring and keep their own label, `none` stays empty.
 */
export function ReasoningChip({ effort }: { effort: string }) {
  const label = formatReasoningEffortLabel(effort)
  const fraction = reasoningEffortFraction(effort)
  return (
    <span
      data-testid="agent-reasoning"
      data-ordinal={reasoningEffortOrdinal(effort)}
      aria-label={`Reasoning effort: ${label}`}
      title={`Reasoning effort: ${label}`}
      className="bg-surface-2 text-fg-muted text-tiny inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full ps-1.5 pe-2.5"
    >
      <svg aria-hidden viewBox="0 0 14 14" className="size-3.5 shrink-0">
        <circle
          cx="7"
          cy="7"
          r="5"
          fill="none"
          strokeWidth="2"
          className="stroke-line"
          strokeDasharray={fraction === undefined ? '2 2' : undefined}
        />
        {fraction ? (
          <circle
            cx="7"
            cy="7"
            r="5"
            fill="none"
            strokeWidth="2"
            strokeLinecap="round"
            className="stroke-info"
            strokeDasharray={`${RING * fraction} ${RING}`}
            transform="rotate(-90 7 7)"
          />
        ) : null}
      </svg>
      {label}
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
    execution.role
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
 * live dot. Unknown model providers use a generic mark.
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
  const main = execution.modelName ? execution.modelIconKey : execution.harnessIconKey
  const showBadge = Boolean(execution.modelName && execution.harnessIconKey)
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

/**
 * The lead agent on a card: who is doing the work. The model is the primary
 * line (the card's title already says what), harness and role beneath it.
 */
export function AgentIdentity({
  execution,
  now,
}: {
  execution: PresenceExecution
  now: number
}) {
  const primary = execution.modelName ?? execution.harnessName
  const meta = [
    execution.modelName ? execution.harnessName : null,
    execution.role ? capitalizeRole(execution.role) : null,
  ].filter((part): part is string => Boolean(part))
  return (
    <div
      data-testid="agent-identity"
      role="group"
      aria-label={agentChipLabel(execution, now)}
      className="flex min-w-0 items-center gap-3"
    >
      <AgentAvatar execution={execution} />
      <div className="min-w-0 flex-1">
        <p data-testid="agent-model" className="text-fg truncate text-sm font-medium">
          {primary}
        </p>
        {meta.length ? (
          <p data-testid="agent-meta" className="text-fg-muted truncate text-xs">
            {meta.join(' · ')}
          </p>
        ) : null}
      </div>
      {execution.reasoning ? <ReasoningChip effort={execution.reasoning} /> : null}
    </div>
  )
}

/** One worker: avatar, assignment title, and model · harness · role + effort. */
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
          data-testid="worker-title"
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
            data-testid="worker-meta"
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

/** What the agent is doing right now: one quiet line, a breathing dot while live. */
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
      className="text-fg-muted flex min-w-0 items-center gap-2 text-[13px] leading-[18px]"
    >
      <span
        aria-hidden
        className={cn(
          'size-1.5 shrink-0 rounded-full',
          live ? 'bg-good live-delivery-breathe' : 'bg-fg-subtle'
        )}
      />
      <span className="min-w-0 truncate">{text}</span>
    </p>
  )
}
