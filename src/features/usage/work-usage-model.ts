/**
 * Turns the usage of a piece of work into what its panel shows. Every page uses
 * these lines and texts, so that a figure looks and reads the same everywhere.
 */
import {
  tokenParts,
  totalTokens,
  type ExecutionUsageRead,
  type SubscriptionShare,
  type UsageFigures,
  type UsageIncompleteReason,
  type UsageSummary,
  type UsageSummaryGroup,
} from '@876/projects/contracts'

import {
  API_PRICE_LABEL,
  API_PRICE_TOOLTIP,
  formatAmount,
  unpricedNote,
} from './usage-amounts'

/** Money is an exact decimal text until it is shown. */
export type ShownFigure = {
  key: 'tokens' | 'apiValue' | 'paid'
  label: string
  tooltip?: string
  /** Null when it is missing, which is never shown as 0. */
  value: string | number | null
  currency: string | null
}

export type UsageLine = {
  key: string
  label: string
  /** The catalog key of a model, for its mark and name. */
  model?: string
  href?: string
  /** How far a line stands below the ones it belongs to. */
  depth: number
  /** The state of an attempt, in words. */
  state?: string
  /** Null when they are missing. */
  tokens: number | null
  apiValue: string | null
  currency: string | null
}

export type WorkUsage = {
  figures: UsageFigures
  lines: UsageLine[]
  share?: SubscriptionShare | null
}

export type TokenSegment = {
  key: string
  label: string
  tokens: number
  tone: 'blue' | 'violet' | 'teal' | 'green' | 'amber'
}

/** Tokens, their API-price value, and what was paid when the viewer may know it. */
export function shownFigures(figures: UsageFigures): ShownFigure[] {
  return [
    {
      key: 'tokens',
      label: 'Tokens',
      value: totalTokens(figures),
      currency: null,
    },
    {
      key: 'apiValue',
      label: API_PRICE_LABEL,
      tooltip: API_PRICE_TOOLTIP,
      value: figures.apiValue,
      currency: figures.currency,
    },
    ...(figures.cash === null
      ? []
      : [
          {
            key: 'paid' as const,
            label:
              figures.cashState === 'estimated' || figures.cashState === 'mixed'
                ? 'Paid (estimated)'
                : 'Paid',
            ...(Number(figures.cash) === 0
              ? { tooltip: 'Covered by a subscription' }
              : {}),
            value: figures.cash,
            currency: figures.cashCurrency,
          },
        ]),
  ]
}

/** The parts of the tokens that together are all of them. */
export function tokenSegments(
  figures: Parameters<typeof tokenParts>[0]
): TokenSegment[] {
  const parts = tokenParts(figures)
  const segments: TokenSegment[] = [
    { key: 'input', label: 'Input', tokens: parts.uncachedInput, tone: 'blue' },
    {
      key: 'cached',
      label: 'Cached',
      tokens: parts.cachedInput,
      tone: 'violet',
    },
    {
      key: 'cache-write',
      label: 'Cache write',
      tokens: parts.cacheWrite,
      tone: 'teal',
    },
    {
      key: 'output',
      label: 'Output',
      tokens: parts.visibleOutput,
      tone: 'green',
    },
    {
      key: 'reasoning',
      label: 'Reasoning',
      tokens: parts.reasoning,
      tone: 'amber',
    },
  ]
  return segments.filter((segment) => segment.tokens > 0)
}

const REASONS: Record<UsageIncompleteReason, string> = {
  running: 'the session is still running',
  'older-reader': 'read by an earlier version',
  'self-reported': 'only reported by the agent',
  'missing-counts': 'some counts are missing',
  'tool-total-higher': 'the tool reports a higher total',
  'file-missing': 'the session file no longer exists',
}

function stateNote(figures: UsageFigures): string | null {
  const { completeness, incompleteReasons, executions } = figures
  if (completeness === 'complete') return null
  if (executions > 1)
    return `Incomplete: ${figures.incompleteExecutions} of ${executions} sessions.`
  if (completeness === 'unavailable')
    return 'Usage is not available for this session.'
  if (incompleteReasons.includes('running'))
    return 'So far. This session is still running.'
  return `Incomplete: ${incompleteReasons.map((reason) => REASONS[reason]).join(', ')}.`
}

/** What a reader must know before they trust the figures. Null when there is nothing. */
export function usageNote(figures: UsageFigures): string | null {
  const notes = [stateNote(figures), unpricedNote(figures.unpricedRequests)]
  return notes.filter(Boolean).join(' ') || null
}

export function shareNote(
  share: SubscriptionShare | null | undefined
): { text: string; tooltip: string } | null {
  const amount = share && formatAmount(share.amount, share.currency)
  if (!share || !amount) return null
  const captured = formatAmount(
    share.accountApiValue,
    share.accountApiValueCurrency
  )
  return {
    text: `About ${amount} of the ${share.planName ? `${share.planName} plan` : 'subscription'}`,
    tooltip: `This work's part of the usage captured for the account in this period, ${captured} at API prices. Missing usage makes this figure too high.`,
  }
}

const lineOf = (
  key: string,
  label: string,
  figures: UsageFigures,
  extra: Partial<UsageLine> = {}
): UsageLine => ({
  key,
  label,
  depth: 0,
  tokens: totalTokens(figures),
  apiValue: figures.apiValue,
  currency: figures.currency,
  ...extra,
})

/** A line without any use says nothing. One with missing counts does. */
const isUsed = (line: UsageLine) => line.tokens !== 0

/** The models of an Issue or a Goal, the most used first. */
export const modelLines = ({ groups }: UsageSummary): UsageLine[] =>
  groups
    .map((group) =>
      lineOf(
        group.key,
        group.key === 'unknown' ? 'Unknown' : group.key,
        group,
        group.key === 'unknown' ? {} : { model: group.key }
      )
    )
    .filter(isUsed)
    .sort((a, b) => (b.tokens ?? 0) - (a.tokens ?? 0))

const STAGE_LABELS: Record<string, string> = {
  planning: 'Planning',
  implementation: 'Implementation',
  review: 'Review',
  failed: 'Failed attempts',
  other: 'Other',
}

/** The kinds of work in a plan. */
export function stageLines({ groups }: UsageSummary): UsageLine[] {
  return Object.entries(STAGE_LABELS)
    .flatMap(([stage, label]) => {
      const group = groups.find((candidate) => candidate.key === stage)
      return group ? [lineOf(stage, label, group)] : []
    })
    .filter(isUsed)
}

/** The phases of a plan in their order, and the work outside of them. */
export function phaseLines(
  { groups }: UsageSummary,
  phases: readonly { id: string; number: number; title: string }[]
): UsageLine[] {
  const known = new Set(phases.map((phase) => phase.id))
  const outside = groups.filter((group) => !known.has(group.key))
  return [
    ...phases.flatMap((phase) => {
      const group = groups.find((candidate) => candidate.key === phase.id)
      return group
        ? [lineOf(phase.id, `Phase ${phase.number} · ${phase.title}`, group)]
        : []
    }),
    ...outside.map((group) =>
      lineOf(group.key, group.label ?? 'Outside a phase', group)
    ),
  ].filter(isUsed)
}

/** What the page already knows about a session. */
export type UsageSession = {
  id: string
  parentExecutionId: string | null
  role: string | null
  createdAt: number
}

export const words = (value: string) =>
  value.replaceAll('-', ' ').replace(/^\w/, (letter) => letter.toUpperCase())

const executionHref = (id: string) =>
  `/runs/executions/${encodeURIComponent(id)}`

/** Each session below the one that started it. */
function sessionTree(
  groups: readonly UsageSummaryGroup[],
  sessions: readonly UsageSession[],
  describe: (
    group: UsageSummaryGroup,
    session: UsageSession | undefined
  ) => Pick<UsageLine, 'label' | 'state'>
): UsageLine[] {
  const byId = new Map(sessions.map((session) => [session.id, session]))
  const used = new Map(
    groups.flatMap((group) => {
      const session = byId.get(group.key)
      const line = lineOf(group.key, '', group, {
        ...describe(group, session),
        href: executionHref(group.key),
      })
      return isUsed(line) ? [[group.key, line]] : []
    })
  )
  /** The nearest session above that has a line of its own; none in a loop. */
  const above = (id: string): string | null => {
    const seen = new Set([id])
    let nearest: string | null = null
    let parent = byId.get(id)?.parentExecutionId ?? null
    while (parent) {
      if (seen.has(parent)) return null
      seen.add(parent)
      if (used.has(parent)) nearest ??= parent
      parent = byId.get(parent)?.parentExecutionId ?? null
    }
    return nearest
  }
  const children = new Map<string | null, string[]>()
  for (const id of used.keys())
    children.set(above(id), [...(children.get(above(id)) ?? []), id])
  const order = (id: string): [number, number] => {
    const session = byId.get(id)
    return [
      session?.role === 'orchestrator' ? 0 : session ? 1 : 2,
      session?.createdAt ?? 0,
    ]
  }
  const walk = (parent: string | null, depth: number): UsageLine[] =>
    (children.get(parent) ?? [])
      .sort((a, b) => {
        const [rankA, startA] = order(a)
        const [rankB, startB] = order(b)
        return rankA - rankB || startA - startB
      })
      .flatMap((id) => [{ ...used.get(id)!, depth }, ...walk(id, depth + 1)])
  return walk(null, 0)
}

/** The orchestrator, its workers, and what each of them started. */
export const runLines = (
  { groups }: UsageSummary,
  sessions: readonly UsageSession[]
): UsageLine[] =>
  sessionTree(groups, sessions, (group, session) => ({
    label:
      session?.role === 'orchestrator'
        ? 'Orchestrator'
        : (group.label ?? words(session?.role ?? 'agent')),
  }))

/** Each attempt at a Brief with its state, and the helpers that it started. */
export function attemptLines(
  { groups }: UsageSummary,
  attempts: readonly (UsageSession & { status: string })[]
): UsageLine[] {
  const numbers = new Map(
    [...attempts]
      .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
      .map((attempt, index) => [
        attempt.id,
        { label: `Attempt ${index + 1}`, state: words(attempt.status) },
      ])
  )
  return sessionTree(
    groups,
    attempts,
    (group) => numbers.get(group.key) ?? { label: group.label ?? 'Helper' }
  )
}

/** One session: what it used itself, with all below it, and by agent. */
export function executionUsage(usage: ExecutionUsageRead): WorkUsage {
  const { own, inclusive, agents, subscriptionShare } = usage
  let helpers = 0
  return {
    figures: own,
    share: subscriptionShare,
    lines: [
      lineOf('own', 'Own usage', own),
      ...(inclusive.executions > own.executions
        ? [lineOf('inclusive', 'With sub-agents and child sessions', inclusive)]
        : []),
      // One agent is the whole session, which has its line already.
      ...(agents.length > 1
        ? agents.map(({ agentId, figures }) =>
            lineOf(
              agentId ?? 'main',
              agentId === null ? 'Main thread' : `Sub-agent ${++helpers}`,
              figures,
              { depth: 1 }
            )
          )
        : []),
    ].filter(isUsed),
  }
}
