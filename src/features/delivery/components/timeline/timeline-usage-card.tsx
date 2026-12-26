'use client'

import Link from 'next/link'
import { Suspense, use } from 'react'
import type { UsageFigures } from '@876/projects/contracts'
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
import { Skeleton } from '@/design-system/data/skeleton'
import { Badge } from '@/design-system/primitives/badge'
import { TokenBar } from '@/features/usage/token-bar'
import { UsageFiguresRow } from '@/features/usage/usage-figures'
import { usageNote } from '@/features/usage/work-usage-model'
import { cn } from '@/lib/utils'
import {
  formatCacheHitRate,
  formatCacheSavings,
  statusBadgeTone,
  type TimelineLane,
} from './timeline-model.js'

/** Figures by execution id; null when they could not be loaded. */
export type UsageBySession = Record<string, UsageFigures> | null

export type TimelineUsageCardProps = {
  /** The session that is selected in the timeline. */
  lane: TimelineLane
  usage: Promise<UsageBySession>
  latencyMs: number | null
  className?: string
}

function CacheLine({ figures }: { figures: UsageFigures }) {
  const hitRate = formatCacheHitRate(figures.cacheHitRate)
  const savings = formatCacheSavings(figures.cacheSavings, figures.currency)
  if (hitRate === null && savings === null) return null
  return (
    <p className="text-caption text-fg-muted flex flex-wrap gap-x-3 tabular-nums">
      {hitRate !== null ? (
        <span>
          Cache hit: <span className="text-fg font-medium">{hitRate}</span>
        </span>
      ) : null}
      {savings !== null ? (
        <span>
          {savings.isCost ? 'Cache cost' : 'Cache savings'}:{' '}
          <span className="text-fg font-medium">{savings.amount}</span>
        </span>
      ) : null}
    </p>
  )
}

function SessionFigures({
  lane,
  usage,
}: Pick<TimelineUsageCardProps, 'lane' | 'usage'>) {
  const bySession = use(usage)
  if (bySession === null)
    return (
      <p className="text-small text-fg-muted">Usage could not be loaded.</p>
    )
  const figures = bySession[lane.id]
  if (!figures && lane.startAt === null)
    return (
      <p className="text-small text-fg-muted">This session has not started.</p>
    )
  // The page of one session has only its own figures.
  if (!figures)
    return (
      <Link
        href={`/runs/executions/${encodeURIComponent(lane.id)}`}
        className="text-small text-fg-muted self-start underline underline-offset-4"
      >
        See the usage on this session’s page
      </Link>
    )
  const note = usageNote(figures)
  return (
    <>
      <UsageFiguresRow figures={figures} />
      <CacheLine figures={figures} />
      <TokenBar tokens={figures} caption="Tokens of the selected session" />
      {note ? <p className="text-caption text-fg-muted">{note}</p> : null}
    </>
  )
}

/** The model, the harness and the usage of the session selected in the timeline. */
export function TimelineUsageCard({
  lane,
  usage,
  latencyMs,
  className,
}: TimelineUsageCardProps) {
  const modelKey =
    lane.execution.canonicalModelKey ?? lane.execution.modelKey ?? null
  const rawModelIdentifier = lane.execution.rawModelIdentifier ?? null
  const harnessIconKey =
    lane.harnessIconKey ??
    (lane.harnessName
      ? resolvePresenceIdentity({ harness: lane.harnessName }).harnessIconKey
      : null)
  const modelLogoKey = resolveModelLogoKey({
    model: lane.modelName,
    iconKey: lane.modelIconKey,
  })
  const detailText = [
    lane.reasoningEffort ? `${lane.reasoningEffort} reasoning` : null,
    lane.routeName && lane.routeName !== 'native'
      ? `via ${lane.routeName}`
      : null,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <Card data-slot="timeline-usage-card" className={cn('min-w-0', className)}>
      <CardHeader className="gap-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {!modelKey && !rawModelIdentifier && modelLogoKey ? (
              <AiBrandIcon
                iconKey={modelLogoKey}
                name={lane.modelName}
                size={16}
              />
            ) : null}
            <div className="min-w-0">
              <CardTitle
                role="heading"
                aria-level={2}
                className="truncate text-sm font-medium"
              >
                {modelKey || rawModelIdentifier ? (
                  <ModelName
                    modelKey={modelKey}
                    rawModelIdentifier={rawModelIdentifier}
                    name={lane.modelName}
                    iconKey={lane.modelIconKey ?? null}
                    showEffort={false}
                    size={16}
                  />
                ) : (
                  lane.modelName
                )}
              </CardTitle>
              {lane.harnessName || detailText ? (
                <p className="text-caption text-fg-muted flex min-w-0 items-center gap-1.5">
                  {lane.harnessName ? (
                    <HarnessMark
                      iconKey={harnessIconKey}
                      name={lane.harnessName}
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
            {lane.status ? (
              <Badge variant="dot" tone={statusBadgeTone(lane.status)}>
                <span className="capitalize">
                  {lane.status.replaceAll('-', ' ')}
                </span>
              </Badge>
            ) : null}
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <Suspense fallback={<Skeleton className="h-24" />}>
          <SessionFigures lane={lane} usage={usage} />
        </Suspense>
        {latencyMs !== null ? (
          <p className="text-caption text-fg-muted tabular-nums">
            Avg model latency:{' '}
            <span className="text-fg font-medium">{latencyMs}ms</span>
          </p>
        ) : null}
      </CardContent>
    </Card>
  )
}
