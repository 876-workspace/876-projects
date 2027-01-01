import { AGENT_TYPES, type AgentTypeKey } from '@876/projects/agent-types'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import { ModelName } from '@/ai/catalog/model-name'
import {
  ClipboardList,
  Eye,
  ReceiptText,
  SearchIcon,
  ShieldCheck,
  Sparkles,
  Terminal,
  Users,
  WrenchIcon,
} from '@/components/ui/icons'
import type { ComponentType, CSSProperties, ReactNode } from 'react'
import { resolveBrandAccent } from '@876/projects/shared/ai-branding/accent'
import { resolveModelLogoKey } from '@876/projects/shared/ai-branding/identity'
import { cn } from '@/lib/utils'
import { formatCompactRelativeTime } from '@/features/agents/polling/relative-time'
import { UNKNOWN_HARNESS } from './identity'
import { HarnessMark } from './harness-mark'
import { identityLine, shortName } from './row-face'
import { SwapText } from './swap-text'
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
      className="bg-filled text-fg-muted text-caption inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full ps-1.5 pe-2.5"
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

// A role that every sub-agent shares says nothing; show only distinguishing ones.
const GENERIC_ROLE =
  /^(general[- ]?purpose|subagent|agent|worker|default|implementer)$/i
export const meaningfulRole = (role: string | null | undefined) =>
  role && !GENERIC_ROLE.test(role.trim()) ? role : null

function capitalizeRole(role: string): string {
  const words = role.replace(/-/g, ' ')
  return `${words[0]?.toLocaleUpperCase()}${words.slice(1)}`
}

/**
 * The agent type's name where the role was shown: the name stored at launch
 * ("Writer", a custom type's own name), or the role itself. A built-in type
 * every worker shares stays hidden, as its role did; a custom one shows.
 */
export function shownType(
  execution: Pick<PresenceExecution, 'role' | 'typeName'>
): string | null {
  const builtIn = execution.role
    ? AGENT_TYPES[execution.role as AgentTypeKey]?.name
    : undefined
  const custom =
    execution.typeName && execution.typeName !== builtIn
      ? execution.typeName
      : null
  if (custom) return custom
  const role = meaningfulRole(execution.role)
  return role ? (builtIn ?? capitalizeRole(role)) : null
}

/** Each role has its own icon and hue; green, amber and red stay for status. */
const ROLES: Record<
  string,
  { icon: ComponentType<{ className?: string }>; hue: string }
> = {
  orchestrator: { icon: Users, hue: 'text-fg' },
  planner: { icon: ClipboardList, hue: 'text-violet' },
  researcher: { icon: SearchIcon, hue: 'text-teal' },
  implementer: { icon: WrenchIcon, hue: 'text-blue' },
  reviewer: { icon: Eye, hue: 'text-pink' },
  verifier: { icon: ShieldCheck, hue: 'text-violet' },
  documenter: { icon: ReceiptText, hue: 'text-slate' },
}

/** What the agent was launched as, in its model line. Nothing when it says nothing. */
function RoleLabel({
  execution,
}: {
  execution: Pick<PresenceExecution, 'role' | 'typeName'>
}) {
  const role = execution.role?.trim().toLowerCase() ?? ''
  const label =
    shownType(execution) ??
    (role === 'implementer' ? AGENT_TYPES.implementer.name : null)
  if (!label) return null
  const { icon: Icon, hue } = ROLES[role] ?? {
    icon: Sparkles,
    hue: 'text-fg-muted',
  }
  return (
    <span className="whitespace-nowrap">
      <Icon
        aria-hidden
        className={cn('me-1 inline size-3.5 align-[-2.5px]', hue)}
      />
      <span data-testid="agent-role">{label}</span>
      {' · '}
    </span>
  )
}

/**
 * A queued worker has no harness yet; saying "Unknown harness" is noise. A
 * launch that failed before a tool was chosen did not start.
 */
export const shownHarness = (
  execution: Pick<
    PresenceExecution,
    'queued' | 'launchFailed' | 'harnessName' | 'endReason'
  >
) =>
  execution.harnessName !== UNKNOWN_HARNESS
    ? execution.harnessName
    : execution.queued
      ? null
      : execution.launchFailed ||
          execution.endReason?.reason === 'startup-failed'
        ? 'Not started'
        : execution.harnessName

export function agentChipLabel(
  execution: PresenceExecution,
  now: number
): string {
  const state = execution.queued
    ? 'Queued'
    : execution.live
      ? 'Live'
      : `Last active ${formatCompactRelativeTime(execution.lastActivityAt, now)}`
  return [
    execution.title,
    execution.modelName,
    shownHarness(execution),
    shownType(execution),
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

/** Brand accent for an agent: its harness, else its model provider. */
export function agentAccentStyle(
  execution: PresenceExecution
): CSSProperties | undefined {
  const accent =
    resolveBrandAccent(execution.harnessIconKey) ??
    resolveBrandAccent(execution.modelIconKey)
  return accent ? ({ '--agent-accent': accent } as CSSProperties) : undefined
}

/**
 * The model's logo in a brand-tinted tile plus a live dot. The tool is named
 * beside the model in the text. Without a known model the tool's mark stands
 * in, then a generic one.
 */
export function AgentAvatar({
  execution,
  size = 'md',
  showState = true,
  label,
}: {
  execution: PresenceExecution
  /** `xs` is a bare logo without the live dot, for a line of text. */
  size?: 'md' | 'sm' | 'xs'
  /** Off where a status beside it already says whether the agent is live. */
  showState?: boolean
  label?: string
}) {
  const main =
    resolveModelLogoKey({
      model: execution.modelKey ?? execution.modelName,
      iconKey: execution.modelIconKey,
    }) ?? execution.harnessIconKey
  const text =
    label ??
    ([execution.modelName, shownHarness(execution)]
      .filter(Boolean)
      .join(' · ') ||
      'Queued agent')
  return (
    <span
      role="img"
      aria-label={text}
      title={text}
      style={agentAccentStyle(execution)}
      className={cn(
        'agent-tile relative inline-flex shrink-0 items-center justify-center rounded-[10px] border',
        size === 'md'
          ? 'size-9'
          : size === 'sm'
            ? 'size-7'
            : 'size-5 rounded-md'
      )}
    >
      <BrandTile
        iconKey={main}
        name={execution.harnessName || execution.modelName || 'Agent'}
        px={size === 'md' ? 20 : size === 'sm' ? 16 : 14}
      />
      {size === 'xs' || !showState ? null : (
        <span
          aria-hidden
          className="absolute -top-0.5 -right-0.5 inline-flex size-2.5"
        >
          {execution.live ? <span className="live-delivery-ping" /> : null}
          <span
            className={cn(
              'ring-card relative size-2.5 rounded-full ring-2',
              execution.live ? 'bg-good' : 'bg-fg-muted'
            )}
          />
        </span>
      )}
    </span>
  )
}

/**
 * The lead agent on a card: who is doing the work.
 * The model icon and harness icon always sit inline right before the model name
 * on the primary row. The `orchestrator` role badge is never shown on the live
 * card face; non-orchestrator distinguishing roles (e.g. Planner, Reviewer)
 * appear in `agent-meta` on multi-agent cards.
 */
export function AgentIdentity({
  execution,
  now,
  solo = false,
}: {
  execution: PresenceExecution
  now: number
  solo?: boolean
}) {
  const harness = shownHarness(execution)
  const badgeRole =
    execution.role?.trim().toLowerCase() !== 'orchestrator'
      ? shownType(execution)
      : null
  return (
    <div
      data-testid="agent-identity"
      role="group"
      aria-label={agentChipLabel(execution, now)}
      className="flex min-w-0 items-center gap-3"
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        {execution.modelName ? (
          <p
            data-testid="agent-model"
            className="text-fg truncate text-sm font-medium"
          >
            <ModelName
              modelKey={execution.modelKey ?? null}
              inCatalog={execution.inCatalog}
              rawModelIdentifier={
                execution.rawModelIdentifier ?? execution.modelName
              }
              name={execution.modelName}
              iconKey={execution.modelIconKey}
              showEffort={false}
              size={14}
              afterIcon={
                harness ? (
                  <HarnessMark
                    iconKey={execution.harnessIconKey}
                    name={harness}
                  />
                ) : null
              }
            />
          </p>
        ) : harness ? (
          <p
            data-testid="agent-model"
            className="text-fg flex min-w-0 items-center gap-1.5 text-sm font-medium"
          >
            <HarnessMark iconKey={execution.harnessIconKey} name={harness} />
            <span className="truncate">{harness}</span>
          </p>
        ) : null}
        {solo || !badgeRole ? null : (
          <div
            data-testid="agent-meta"
            className="text-fg-muted flex min-w-0 items-center gap-1.5 text-xs"
          >
            <span
              aria-hidden
              data-testid="agent-live-dot"
              data-live={execution.live ? 'true' : 'false'}
              className="relative inline-flex size-2 shrink-0"
            >
              {execution.live ? <span className="live-delivery-ping" /> : null}
              <span
                className={cn(
                  'relative size-2 rounded-full',
                  execution.live ? 'bg-good' : 'bg-fg-muted'
                )}
              />
            </span>
            <span
              data-testid="agent-role"
              title={badgeRole}
              className="bg-filled text-fg-muted inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[11px] font-medium"
            >
              {badgeRole}
            </span>
          </div>
        )}
      </div>
      {execution.reasoning ? (
        <ReasoningChip effort={execution.reasoning} />
      ) : null}
    </div>
  )
}

/** A row's face name: its Brief or Issue title, shortened. Never the live activity. */
export function rowName(execution: PresenceExecution): string {
  return shortName(execution.stableTitle ?? execution.title)
}

/**
 * One worker's face: brand avatar beside its short name (up to two lines) and
 * one identity line: harness mark before model · effort. Summary, role, machine
 * and telemetry belong to the row's Details, never here.
 */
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
  /** Replaces the plain title text, e.g. a link; it may wrap. */
  titleNode?: ReactNode
}) {
  const meta = identityLine(execution)
  const harness = shownHarness(execution)
  const name = rowName(execution)
  return (
    <div
      data-testid="agent-identity"
      role="group"
      aria-label={agentChipLabel(execution, now)}
      className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3"
    >
      <span className="row-span-2 flex">
        <AgentAvatar execution={execution} size={size} showState={false} />
      </span>
      <div className="min-w-0 space-y-1">
        <p
          data-testid="worker-title"
          title={execution.stableTitle ?? execution.title}
          className={cn(
            'text-fg line-clamp-2 min-w-0 font-medium [overflow-wrap:anywhere]',
            size === 'md' ? 'text-base leading-6' : 'text-sm leading-[18px]'
          )}
        >
          {titleNode ?? name}
        </p>
      </div>
      {trailing}
      {harness || meta ? (
        <p
          data-testid="worker-meta"
          title={meta || undefined}
          className="text-fg-muted col-span-2 col-start-2 mt-1 min-w-0 text-xs leading-4 [overflow-wrap:anywhere]"
        >
          <RoleLabel execution={execution} />
          {execution.modelName ? (
            <>
              <ModelName
                modelKey={execution.modelKey ?? null}
                inCatalog={execution.inCatalog}
                rawModelIdentifier={
                  execution.rawModelIdentifier ?? execution.modelName
                }
                name={execution.modelName}
                iconKey={execution.modelIconKey}
                showEffort={false}
                showIcon={false}
                className="text-fg-muted align-baseline"
              />
              {execution.reasoning ? (
                // On a phone it is in the details, so the line stays whole.
                <span className="hidden @min-[26rem]:inline">
                  {' · '}
                  {execution.reasoning}
                </span>
              ) : null}
            </>
          ) : (
            <span>{[harness, meta].filter(Boolean).join(' · ')}</span>
          )}
        </p>
      ) : null}
    </div>
  )
}

/** What the agent is doing right now: one quiet line, a breathing dot while live. */
export function CurrentTaskLine({
  text,
  live,
  at,
  now,
}: {
  text: string | null
  live: boolean
  /** When the text was observed (unix seconds); shown as an honest age. */
  at?: number
  now?: number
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
          live ? 'bg-good live-delivery-breathe' : 'bg-fg-muted'
        )}
      />
      <span className="min-w-0 truncate">
        <SwapText value={text} className="inline" />
      </span>
      {at !== undefined && now !== undefined ? (
        <time
          suppressHydrationWarning
          dateTime={new Date(at * 1000).toISOString()}
          className="text-fg-muted shrink-0 text-xs tabular-nums"
        >
          · {formatCompactRelativeTime(at, now)}
        </time>
      ) : null}
    </p>
  )
}
