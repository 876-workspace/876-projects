'use client'

import * as React from 'react'
import Link from 'next/link'
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from '@/components/ui/components/hover-card'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/design-system/overlays/sheet'
import { Badge } from '@/design-system/primitives/badge'
import { Skeleton } from '@/design-system/data/skeleton'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import {
  formatInputOutputPrice,
  formatTokenCount,
  formatUtcDate,
  isDeprecatedModel,
  isNewModel,
} from './format'
import type { ModelHoverSummary } from './types'

const summaryCache = new Map<string, ModelHoverSummary>()
const inflightRequests = new Map<string, Promise<ModelHoverSummary | null>>()

export function clearModelSummaryCache() {
  summaryCache.clear()
  inflightRequests.clear()
}

async function fetchModelSummary(
  modelKey: string
): Promise<ModelHoverSummary | null> {
  const cached = summaryCache.get(modelKey)
  if (cached) return cached

  const existing = inflightRequests.get(modelKey)
  if (existing) return existing

  const promise = (async () => {
    try {
      const response = await fetch(
        `/api/ai-catalog/models/${encodeURIComponent(modelKey)}/summary`,
        { credentials: 'same-origin' }
      )
      if (!response.ok) return null
      const payload = (await response.json()) as {
        data?: ModelHoverSummary | null
      }
      if (!payload?.data) return null
      summaryCache.set(modelKey, payload.data)
      return payload.data
    } catch {
      return null
    } finally {
      inflightRequests.delete(modelKey)
    }
  })()

  inflightRequests.set(modelKey, promise)
  return promise
}

function isTouchDevice(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function')
    return false
  return window.matchMedia('(hover: none), (pointer: coarse)').matches
}

function ModelSummaryBody({
  modelKey,
  fallbackName,
  fallbackIconKey,
  summary,
  loading,
  failed,
  onNavigate,
}: {
  modelKey: string
  fallbackName?: string | null
  fallbackIconKey?: string | null
  summary: ModelHoverSummary | null
  loading: boolean
  failed: boolean
  onNavigate?: () => void
}) {
  const modelHref = `/runs/ai-catalog/models/${encodeURIComponent(modelKey)}`

  if (loading && !summary) {
    return (
      <div className="flex flex-col gap-3" data-testid="model-hover-loading">
        <div className="flex items-center gap-2">
          <AiBrandIcon
            iconKey={fallbackIconKey}
            name={fallbackName ?? modelKey}
            size={20}
          />
          <span className="text-fg text-small font-medium">
            {fallbackName ?? modelKey}
          </span>
        </div>
        <Skeleton className="h-20 w-full" />
      </div>
    )
  }

  if (failed && !summary) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-fg text-small font-medium">
          {fallbackName ?? modelKey}
        </p>
        <p className="text-fg-muted text-caption">
          Catalogue details are unavailable.
        </p>
        <Link
          href={modelHref}
          onClick={onNavigate}
          className="text-accent-fg text-caption font-medium underline-offset-4 hover:underline"
        >
          View model
        </Link>
      </div>
    )
  }

  const data = summary
  const name = data?.model.name ?? fallbackName ?? modelKey
  const iconKey = data?.model.iconKey ?? fallbackIconKey
  const developerLabel =
    data?.model.developerName ?? data?.model.developerOrgKey ?? null
  const familyTrail =
    data && data.familyPath.length > 0
      ? data.familyPath.map((node) => node.name).join(' › ')
      : null
  const subtitle = [developerLabel, familyTrail].filter(Boolean).join(' · ')
  const showNew = data ? isNewModel(data.model.releasedAt) : false
  const showDeprecated = data ? isDeprecatedModel(data.model) : false

  const priceText = data?.directPrice
    ? `${formatInputOutputPrice(
        data.directPrice.inputPerMillion,
        data.directPrice.outputPerMillion,
        data.directPrice.currency
      )} per 1M`
    : '—'
  const effortsText =
    data && data.efforts.length > 0 ? data.efforts.join(', ') : '—'
  const usageCount = data?.usage30d ?? 0
  const runsWord = usageCount === 1 ? 'run' : 'runs'

  return (
    <div className="flex flex-col gap-3" data-slot="model-hover-card-body">
      <div className="flex items-start gap-2.5">
        <AiBrandIcon iconKey={iconKey} name={name} size={20} className="mt-0.5" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-fg text-small font-medium break-words">
              {name}
            </span>
            {showNew ? (
              <Badge variant="pill" tone="info">
                New
              </Badge>
            ) : null}
            {showDeprecated ? (
              <Badge variant="pill" tone="warning">
                Deprecated
              </Badge>
            ) : null}
          </div>
          {subtitle ? (
            <p className="text-fg-muted text-caption mt-0.5 break-words">
              {subtitle}
            </p>
          ) : null}
        </div>
      </div>

      <dl className="divide-divider border-line divide-y border-y text-xs">
        <div className="flex items-baseline justify-between gap-3 py-1.5">
          <dt className="text-fg-muted shrink-0">Context</dt>
          <dd className="text-fg text-right font-medium tabular-nums">
            {formatTokenCount(data?.model.contextWindow)}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 py-1.5">
          <dt className="text-fg-muted shrink-0">Max output</dt>
          <dd className="text-fg text-right font-medium tabular-nums">
            {formatTokenCount(data?.model.maxOutputTokens)}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 py-1.5">
          <dt className="text-fg-muted shrink-0">Efforts</dt>
          <dd className="text-fg min-w-0 text-right font-medium break-words">
            {effortsText}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 py-1.5">
          <dt className="text-fg-muted shrink-0">Knowledge</dt>
          <dd className="text-fg text-right font-medium">
            {data?.model.knowledgeCutoff ?? '—'}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 py-1.5">
          <dt className="text-fg-muted shrink-0">Released</dt>
          <dd className="text-fg text-right font-medium tabular-nums">
            {formatUtcDate(data?.model.releasedAt)}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 py-1.5">
          <dt className="text-fg-muted shrink-0">API list price</dt>
          <dd className="text-fg text-right font-medium tabular-nums">
            {priceText}
          </dd>
        </div>
      </dl>

      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="text-fg-muted tabular-nums">
          Used 30 days: {usageCount} {runsWord}
        </span>
        <Link
          href={modelHref}
          onClick={onNavigate}
          className="text-accent-fg shrink-0 font-medium underline-offset-4 hover:underline"
        >
          View model
        </Link>
      </div>
    </div>
  )
}

export type ModelHoverCardProps = {
  modelKey: string
  fallbackName?: string | null
  fallbackIconKey?: string | null
  href: string
  className?: string
  children: React.ReactNode
}

export function ModelHoverCard({
  modelKey,
  fallbackName,
  fallbackIconKey,
  href,
  className,
  children,
}: ModelHoverCardProps) {
  const [hoverOpen, setHoverOpen] = React.useState(false)
  const [sheetOpen, setSheetOpen] = React.useState(false)
  const [fetched, setFetched] = React.useState<{
    key: string
    summary: ModelHoverSummary | null
    loading: boolean
    failed: boolean
  }>({ key: modelKey, summary: null, loading: false, failed: false })
  const lastPointerTypeRef = React.useRef<string | null>(null)

  const cachedSummary = summaryCache.get(modelKey) ?? null
  const summary =
    cachedSummary ?? (fetched.key === modelKey ? fetched.summary : null)
  const loading = fetched.key === modelKey ? fetched.loading : false
  const failed = fetched.key === modelKey ? fetched.failed : false

  const ensureLoaded = React.useCallback(() => {
    const cached = summaryCache.get(modelKey)
    if (cached) {
      setFetched({ key: modelKey, summary: cached, loading: false, failed: false })
      return
    }
    setFetched({ key: modelKey, summary: null, loading: true, failed: false })
    void fetchModelSummary(modelKey).then((data) => {
      setFetched({
        key: modelKey,
        summary: data,
        loading: false,
        failed: !data,
      })
    })
  }, [modelKey])

  const handleOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      if (nextOpen && (lastPointerTypeRef.current === 'touch' || isTouchDevice())) {
        return
      }
      setHoverOpen(nextOpen)
      if (nextOpen) ensureLoaded()
    },
    [ensureLoaded]
  )

  const handlePointerDown = React.useCallback(
    (event: React.PointerEvent<HTMLAnchorElement>) => {
      lastPointerTypeRef.current = event.pointerType
    },
    []
  )

  const handleClick = React.useCallback(
    (event: React.MouseEvent<HTMLAnchorElement>) => {
      event.stopPropagation()
      if (lastPointerTypeRef.current === 'touch' || isTouchDevice()) {
        event.preventDefault()
        setHoverOpen(false)
        setSheetOpen(true)
        ensureLoaded()
      }
    },
    [ensureLoaded]
  )

  return (
    <>
      <HoverCard open={hoverOpen} onOpenChange={handleOpenChange}>
        <HoverCardTrigger
          delay={200}
          closeDelay={150}
          render={
            <Link
              href={href}
              onPointerDown={handlePointerDown}
              onClick={handleClick}
              className={className}
            />
          }
        >
          {children}
        </HoverCardTrigger>
        <HoverCardContent
          align="start"
          sideOffset={6}
          className="bg-raised text-fg border-line shadow-pop w-80 max-w-[calc(100vw-2rem)] border p-4 ring-0"
        >
          <ModelSummaryBody
            modelKey={modelKey}
            fallbackName={fallbackName}
            fallbackIconKey={fallbackIconKey}
            summary={summary}
            loading={loading}
            failed={failed}
            onNavigate={() => setHoverOpen(false)}
          />
        </HoverCardContent>
      </HoverCard>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="bottom" className="p-5">
          <SheetHeader className="sr-only">
            <SheetTitle>
              {summary?.model.name ?? fallbackName ?? modelKey}
            </SheetTitle>
            <SheetDescription>Model catalogue summary</SheetDescription>
          </SheetHeader>
          <ModelSummaryBody
            modelKey={modelKey}
            fallbackName={fallbackName}
            fallbackIconKey={fallbackIconKey}
            summary={summary}
            loading={loading}
            failed={failed}
            onNavigate={() => setSheetOpen(false)}
          />
        </SheetContent>
      </Sheet>
    </>
  )
}
