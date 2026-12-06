import type { UsageSummary, UsageSummaryGroup } from '@876/projects/contracts'

import { ModelName } from '@/ai/catalog/model-name'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import {
  costBasisLabel,
  formatCacheHitRate,
  formatCompactNumber,
  formatUsd,
  summarizeUsageTotals,
} from '@/features/delivery/components/timeline/timeline-model'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { cn } from '@/lib/utils'

export type AiUsageScope = { issueId: string } | { goalId: string }

export type AiUsageSummaryProps = {
  scope: AiUsageScope
  orgId?: string
  since?: string
  until?: string
  variant?: 'card' | 'panel'
  className?: string
}

const DEFAULT_LOOKBACK_DAYS = 364
const MAX_MODELS = 5

function defaultDateWindow(): { since: string; until: string } {
  const nowMs = Date.now()
  const until = new Date(nowMs).toISOString().slice(0, 10)
  const since = new Date(nowMs - DEFAULT_LOOKBACK_DAYS * 86_400_000)
    .toISOString()
    .slice(0, 10)
  return { since, until }
}

function groupTotalTokens(group: UsageSummaryGroup): number {
  return (
    group.inputTokens +
    group.outputTokens +
    group.reasoningTokens
  )
}

export type AiUsageSummaryViewProps = {
  modelSummary: UsageSummary
  executionCount: number
  efforts?: readonly string[]
  variant?: 'card' | 'panel'
  className?: string
}

export function AiUsageSummaryView({
  modelSummary,
  executionCount,
  efforts = [],
  variant = 'card',
  className,
}: AiUsageSummaryViewProps) {
  const groups = modelSummary.groups
  if (executionCount <= 0 && groups.length === 0) return null

  const totals = summarizeUsageTotals(modelSummary)
  const groupsTotalTokens = groups.reduce(
    (sum, group) => sum + groupTotalTokens(group),
    0
  )
  const totalTokens =
    groupsTotalTokens > 0 ? groupsTotalTokens : (totals.totalTokens ?? 0)
  const isUnknownCost =
    totals.costBasis === 'unknown' || totals.totalCostUsd === null
  const costText = isUnknownCost
    ? 'Unknown'
    : formatUsd(totals.totalCostUsd!, totals.costCurrency)
  const basisText = costBasisLabel(totals.costBasis)
  const unpricedNote =
    totals.unpricedObservations > 0
      ? `excludes ${totals.unpricedObservations} unpriced`
      : null
  const cacheHitText = formatCacheHitRate(totals.cacheHitRate)

  const recordedEfforts = efforts.filter(
    (effort) => effort.trim().length > 0 && effort !== 'unknown'
  )
  const singleEffort = recordedEfforts.length === 1 ? recordedEfforts[0]! : null

  const sortedModels = [...groups]
    .sort((a, b) => groupTotalTokens(b) - groupTotalTokens(a))
    .slice(0, MAX_MODELS)

  const body = (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-small">
        <div>
          <dt className="text-fg-muted text-caption">Executions</dt>
          <dd className="text-fg font-medium tabular-nums">{executionCount}</dd>
        </div>
        <div>
          <dt className="text-fg-muted text-caption">Tokens</dt>
          <dd className="text-fg font-medium tabular-nums">
            {formatCompactNumber(totalTokens)}
          </dd>
        </div>
        <div>
          <dt className="text-fg-muted text-caption">Cost</dt>
          <dd className="text-fg font-medium tabular-nums">
            <span>{costText}</span>
            {!isUnknownCost ? (
              <span className="text-fg-muted text-caption ml-1 font-normal">
                {basisText}
              </span>
            ) : null}
            {unpricedNote ? (
              <span className="text-fg-muted text-caption block font-normal">
                {unpricedNote}
              </span>
            ) : null}
          </dd>
        </div>
        <div>
          <dt className="text-fg-muted text-caption">Cache hit rate</dt>
          <dd className="text-fg font-medium tabular-nums">
            {cacheHitText ?? '—'}
          </dd>
        </div>
      </dl>

      {sortedModels.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <div className="text-fg-muted text-caption flex items-center justify-between">
            <span>Models</span>
            {recordedEfforts.length > 1 ? (
              <span>Efforts: {recordedEfforts.join(', ')}</span>
            ) : null}
          </div>
          <ul className="flex flex-col gap-1.5">
            {sortedModels.map((group) => {
              const tokens = groupTotalTokens(group)
              const share =
                totalTokens > 0 ? Math.round((tokens / totalTokens) * 100) : 0
              const modelKey = group.key === 'unknown' ? null : group.key
              return (
                <li
                  key={group.key}
                  className="text-small flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <ModelName
                      modelKey={modelKey}
                      rawModelIdentifier={
                        modelKey === null ? 'Unknown' : group.key
                      }
                      name={modelKey === null ? 'Unknown' : group.key}
                      effort={singleEffort}
                      showEffort={singleEffort !== null}
                      size={14}
                    />
                  </div>
                  <span className="text-fg-muted shrink-0 text-caption tabular-nums">
                    {share}%
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}

      <p className="text-fg-muted text-caption">Includes delegated work</p>
    </div>
  )

  if (variant === 'panel') {
    return (
      <section
        aria-label="AI usage"
        data-slot="ai-usage-summary"
        className={cn('border-line border-t px-3.5 py-3', className)}
      >
        <h3 className="text-fg text-small mb-2 font-medium">AI usage</h3>
        {body}
      </section>
    )
  }

  return (
    <Card
      aria-label="AI usage"
      data-slot="ai-usage-summary"
      className={className}
    >
      <CardHeader className="pb-0">
        <CardTitle role="heading" aria-level={2}>
          AI usage
        </CardTitle>
      </CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  )
}

export async function AiUsageSummary({
  scope,
  orgId,
  since,
  until,
  variant = 'card',
  className,
}: AiUsageSummaryProps) {
  if (!projects.delivery?.usage?.summary) return null

  const resolvedOrgId = orgId ?? (await requireProjectsContext()).orgId
  const window = since && until ? { since, until } : defaultDateWindow()
  const baseQuery = {
    since: since ?? window.since,
    until: until ?? window.until,
    ...scope,
  }

  const [modelResult, executionResult, reasoningResult] = await Promise.all([
    projects.delivery.usage
      .summary(resolvedOrgId, { ...baseQuery, groupBy: 'model' })
      .catch(() => ({ data: null, error: null })),
    projects.delivery.usage
      .summary(resolvedOrgId, { ...baseQuery, groupBy: 'execution' })
      .catch(() => ({ data: null, error: null })),
    projects.delivery.usage
      .summary(resolvedOrgId, { ...baseQuery, groupBy: 'reasoning' })
      .catch(() => ({ data: null, error: null })),
  ])

  if (!modelResult || modelResult.error || !modelResult.data) return null

  const executionCount =
    executionResult && !executionResult.error && executionResult.data
      ? executionResult.data.groups.length
      : modelResult.data.groups.length

  if (executionCount === 0 && modelResult.data.groups.length === 0) {
    return null
  }

  const efforts =
    reasoningResult && !reasoningResult.error && reasoningResult.data
      ? reasoningResult.data.groups.map((group) => group.key)
      : []

  return (
    <AiUsageSummaryView
      modelSummary={modelResult.data}
      executionCount={executionCount}
      efforts={efforts}
      variant={variant}
      className={className}
    />
  )
}
