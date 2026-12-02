import { SrTable } from '@/components/ui/dashboard/charts/sr-table'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Badge } from '@/design-system/primitives/badge'
import { cn } from '@/lib/utils'
import {
  formatCompactNumber,
  formatUsd,
  statusBadgeTone,
  type UsageBreakdown,
} from './timeline-model.js'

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
  const formattedCost = formatUsd(usage.costUsd, usage.currency)

  const segments: BarSegment[] = [
    ...(usage.plainInputTokens > 0
      ? [
          {
            key: 'input',
            label: 'Input',
            tokens: usage.plainInputTokens,
            tone: 'blue' as const,
          },
        ]
      : []),
    ...(usage.cachedInputTokens > 0
      ? [
          {
            key: 'cached',
            label: 'Cached',
            tokens: usage.cachedInputTokens,
            tone: 'violet' as const,
          },
        ]
      : []),
    ...(usage.cacheWriteTokens > 0
      ? [
          {
            key: 'cache-write',
            label: 'Cache write',
            tokens: usage.cacheWriteTokens,
            tone: 'teal' as const,
          },
        ]
      : []),
    ...(usage.outputTokens > 0
      ? [
          {
            key: 'output',
            label: 'Output',
            tokens: usage.outputTokens,
            tone: 'green' as const,
          },
        ]
      : []),
    ...(usage.reasoningTokens > 0
      ? [
          {
            key: 'reasoning',
            label: 'Reasoning',
            tokens: usage.reasoningTokens,
            tone: 'amber' as const,
          },
        ]
      : []),
  ]

  const segmentTotal = segments.reduce((sum, seg) => sum + seg.tokens, 0)

  return (
    <Card data-slot="timeline-usage-card" className={cn('min-w-0', className)}>
      <CardHeader className="gap-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <AiBrandIcon
              iconKey={usage.modelIconKey}
              name={usage.modelName}
              size={16}
            />
            <div className="min-w-0">
              <CardTitle
                role="heading"
                aria-level={2}
                className="truncate text-sm font-medium"
              >
                {usage.modelName}
              </CardTitle>
              {usage.harnessName || usage.reasoningEffort ? (
                <p className="text-caption text-fg-muted truncate">
                  {[
                    usage.harnessName,
                    usage.reasoningEffort
                      ? `${usage.reasoningEffort} reasoning`
                      : null,
                    usage.routeName && usage.routeName !== 'native'
                      ? `via ${usage.routeName}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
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
                  {usage.isCostEstimate ? 'Est. cost' : 'Cost'}
                </dt>
                <dd className="text-heading text-fg font-medium">
                  {formattedCost ?? '—'}
                </dd>
              </div>
            </dl>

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
                    const groupTotal = group.inputTokens + group.outputTokens
                    const groupCost = formatUsd(
                      group.estimatedCost,
                      group.currency ?? usage.currency
                    )
                    return (
                      <li
                        key={group.key}
                        className="flex items-center justify-between gap-2 py-1.5 first:pt-0 last:pb-0"
                      >
                        <span className="text-fg min-w-0 truncate font-medium">
                          {group.key}
                        </span>
                        <span className="text-fg-muted shrink-0">
                          {formatCompactNumber(groupTotal)}
                          {groupCost ? ` · ${groupCost}` : ''}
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
