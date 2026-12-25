'use client'

import { SrTable } from '@/components/ui/dashboard/charts/sr-table'
import { tokenParts, totalTokens } from '@876/projects/contracts'
import { resolveModelLogoKey } from '@876/projects/shared/ai-branding/identity'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import { ModelName } from '@/ai/catalog/model-name'
import { HarnessMark } from '@/features/agents/presence/harness-mark'
import { resolvePresenceIdentity } from '@/features/agents/presence/identity'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/design-system/overlays/tooltip'
import { Badge } from '@/design-system/primitives/badge'
import { cn } from '@/lib/utils'
import {
  costBasisLabel,
  formatCacheHitRate,
  formatCacheSavings,
  formatCompactNumber,
  formatUsd,
  statusBadgeTone,
  type UsageBreakdown,
} from './timeline-model.js'

const API_EQUIVALENT_TOOLTIP =
  "List price on the developer's API for these tokens. Not your subscription bill."

export type TimelineUsageCardProps = {
  usage: UsageBreakdown
  className?: string
}

type BarSegment = {
  key: string
  label: string
  tokens: number
  tone: 'blue' | 'violet' | 'teal' | 'green' | 'amber'
}

/**
 * Right-column Usage card modelled after f01.png on Console tokens.
 * Shows model attribution, tokens in/out/cached, estimated cost, and a
 * segmented distribution bar. Context-window breakdown is intentionally
 * omitted because no Projects API returns context usage (D03 / Req 4).
 */
export function TimelineUsageCard({
  usage,
  className,
}: TimelineUsageCardProps) {
  const isUnknownCost =
    usage.costBasis === 'unknown' || usage.costUsd === null
  const formattedCost = isUnknownCost
    ? null
    : formatUsd(usage.costUsd, usage.currency)
  const formattedCacheHitRate = formatCacheHitRate(usage.cacheHitRate)
  const cacheSavings = formatCacheSavings(usage.cacheSavings, usage.currency)
  const parts = tokenParts(usage)

  const segments: BarSegment[] = [
    ...(parts.uncachedInput > 0
      ? [
          {
            key: 'input',
            label: 'Input',
            tokens: parts.uncachedInput,
            tone: 'blue' as const,
          },
        ]
      : []),
    ...(parts.cachedInput > 0
      ? [
          {
            key: 'cached',
            label: 'Cached',
            tokens: parts.cachedInput,
            tone: 'violet' as const,
          },
        ]
      : []),
    ...(parts.cacheWrite > 0
      ? [
          {
            key: 'cache-write',
            label: 'Cache write',
            tokens: parts.cacheWrite,
            tone: 'teal' as const,
          },
        ]
      : []),
    ...(parts.visibleOutput > 0
      ? [
          {
            key: 'output',
            label: 'Output',
            tokens: parts.visibleOutput,
            tone: 'green' as const,
          },
        ]
      : []),
    ...(parts.reasoning > 0
      ? [
          {
            key: 'reasoning',
            label: 'Reasoning',
            tokens: parts.reasoning,
            tone: 'amber' as const,
          },
        ]
      : []),
  ]

  const segmentTotal = segments.reduce((sum, seg) => sum + seg.tokens, 0)
  const harnessIconKey =
    usage.harnessIconKey ??
    (usage.harnessName
      ? resolvePresenceIdentity({ harness: usage.harnessName }).harnessIconKey
      : null)
  const modelLogoKey = resolveModelLogoKey({
    model: usage.modelName,
    iconKey: usage.modelIconKey,
  })
  const detailText = [
    usage.reasoningEffort ? `${usage.reasoningEffort} reasoning` : null,
    usage.routeName && usage.routeName !== 'native'
      ? `via ${usage.routeName}`
      : null,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <Card data-slot="timeline-usage-card" className={cn('min-w-0', className)}>
      <CardHeader className="gap-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {!usage.modelKey && !usage.rawModelIdentifier && modelLogoKey ? (
              <AiBrandIcon
                iconKey={modelLogoKey}
                name={usage.modelName}
                size={16}
              />
            ) : null}
            <div className="min-w-0">
              <CardTitle
                role="heading"
                aria-level={2}
                className="truncate text-sm font-medium"
              >
                {usage.modelKey || usage.rawModelIdentifier ? (
                  <ModelName
                    modelKey={usage.modelKey ?? null}
                    rawModelIdentifier={usage.rawModelIdentifier ?? null}
                    name={usage.modelName}
                    iconKey={usage.modelIconKey ?? null}
                    showEffort={false}
                    size={16}
                  />
                ) : (
                  usage.modelName
                )}
              </CardTitle>
              {usage.harnessName || detailText ? (
                <p className="text-caption text-fg-muted flex min-w-0 items-center gap-1.5">
                  {usage.harnessName ? (
                    <HarnessMark
                      iconKey={harnessIconKey}
                      name={usage.harnessName}
                    />
                  ) : null}
                  {detailText ? (
                    <span className="min-w-0 truncate">{detailText}</span>
                  ) : null}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end gap-1">
            <span className="text-caption text-fg-muted">
              {usage.scopeLabel}
            </span>
            {usage.statusLabel ? (
              <Badge variant="dot" tone={statusBadgeTone(usage.statusLabel)}>
                <span className="capitalize">
                  {usage.statusLabel.replaceAll('-', ' ')}
                </span>
              </Badge>
            ) : null}
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {usage.hasUsage ? (
          <>
            {/* KPI strip: real API values only */}
            <dl className="grid grid-cols-3 gap-3 tabular-nums">
              <div className="min-w-0">
                <dt className="text-caption text-fg-muted">Input</dt>
                <dd className="text-heading text-fg font-medium">
                  {formatCompactNumber(usage.inputTokens)}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-caption text-fg-muted">Output</dt>
                <dd className="text-heading text-fg font-medium">
                  {formatCompactNumber(usage.outputTokens)}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-caption text-fg-muted">
                  {formattedCost !== null &&
                  usage.costBasis === 'api-equivalent' ? (
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger
                          type="button"
                          className="cursor-help underline decoration-dotted underline-offset-2"
                        >
                          {costBasisLabel(usage.costBasis)}
                        </TooltipTrigger>
                        <TooltipContent>{API_EQUIVALENT_TOOLTIP}</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  ) : formattedCost !== null ? (
                    costBasisLabel(usage.costBasis)
                  ) : (
                    'Cost'
                  )}
                </dt>
                <dd className="text-heading text-fg font-medium">
                  {formattedCost ?? 'Unknown'}
                </dd>
                {usage.unpricedObservations > 0 ? (
                  <p className="text-caption text-fg-muted">
                    excludes {usage.unpricedObservations} unpriced
                  </p>
                ) : null}
              </div>
            </dl>

            {formattedCacheHitRate !== null ||
            cacheSavings !== null ? (
              <p className="text-caption text-fg-muted tabular-nums">
                {formattedCacheHitRate !== null ? (
                  <>
                    Cache hit:{' '}
                    <span className="text-fg font-medium">
                      {formattedCacheHitRate}
                    </span>
                  </>
                ) : null}
                {formattedCacheHitRate !== null &&
                cacheSavings !== null
                  ? ' · '
                  : null}
                {cacheSavings !== null ? (
                  <>
                    {cacheSavings.isCost ? 'Cache cost' : 'Cache savings'}:{' '}
                    <span className="text-fg font-medium">
                      {cacheSavings.amount}
                    </span>
                  </>
                ) : null}
              </p>
            ) : null}

            {usage.latencyMs !== null ? (
              <p className="text-caption text-fg-muted tabular-nums">
                Avg model latency:{' '}
                <span className="text-fg font-medium">
                  {usage.latencyMs}ms
                </span>
              </p>
            ) : null}

            {/* Console segmented bar */}
            {segmentTotal > 0 ? (
              <div className="flex flex-col gap-2">
                <div
                  role="img"
                  aria-label={`Token breakdown: ${segments
                    .map(
                      (seg) =>
                        `${seg.label} ${formatCompactNumber(seg.tokens)}`
                    )
                    .join(', ')}`}
                  className="bg-track rounded-pill flex h-2.5 gap-0.5 overflow-hidden"
                >
                  {segments.map((seg) => {
                    const share = Math.max(
                      1,
                      Math.round((seg.tokens / segmentTotal) * 1000)
                    )
                    return (
                      <div
                        key={seg.key}
                        data-segment={seg.key}
                        data-tone={seg.tone}
                        className="rounded-pill min-w-0.5 bg-(--tone)"
                        style={{ flex: `${share} 1 0` }}
                      />
                    )
                  })}
                </div>

                <div className="text-caption text-fg-muted flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
                  {segments.map((seg) => (
                    <span
                      key={seg.key}
                      className="inline-flex items-center gap-1.5"
                    >
                      <span
                        aria-hidden="true"
                        data-tone={seg.tone}
                        className="size-2 shrink-0 rounded-full bg-(--tone)"
                      />
                      <span>
                        {seg.label}{' '}
                        <span className="text-fg font-medium">
                          {formatCompactNumber(seg.tokens)}
                        </span>
                      </span>
                    </span>
                  ))}
                </div>

                <SrTable
                  caption={`${usage.scopeLabel} token breakdown`}
                  columns={['Category', 'Tokens', 'Share']}
                  rows={segments.map((seg) => [
                    seg.label,
                    String(seg.tokens),
                    `${Math.round((seg.tokens / segmentTotal) * 100)}%`,
                  ])}
                />
              </div>
            ) : null}

            {/* Multi-model summary when viewing Run-level usage */}
            {usage.scope === 'run' && usage.modelGroups.length > 1 ? (
              <div className="border-divider border-t pt-3">
                <p className="text-caption text-fg-muted mb-2 font-medium">
                  By model
                </p>
                <ul className="divide-divider flex flex-col divide-y text-xs tabular-nums">
                  {usage.modelGroups.map((group) => {
                    const groupTotal = totalTokens(group)
                    const groupCost =
                      group.costBasis === 'unknown' || group.cost === null
                        ? null
                        : formatUsd(
                            group.cost,
                            group.currency ?? usage.currency
                          )
                    return (
                      <li
                        key={group.key}
                        className="flex items-center justify-between gap-2 py-1.5 first:pt-0 last:pb-0"
                      >
                        <ModelName
                          modelKey={
                            group.key === 'unknown' ? null : group.key
                          }
                          rawModelIdentifier={group.key}
                          showEffort={false}
                          size={14}
                          className="text-fg min-w-0 font-medium"
                        />
                        <span className="text-fg-muted shrink-0">
                          {formatCompactNumber(groupTotal)}
                          {groupCost ? ` · ${groupCost}` : ' · Unknown'}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ) : null}
          </>
        ) : (
          <p className="text-small text-fg-muted">
            No token usage recorded yet.
          </p>
        )}
      </CardContent>
    </Card>
  )
}
