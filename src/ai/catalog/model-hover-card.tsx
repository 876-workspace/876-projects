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
import { resolveModelLogoKey } from '@876/projects/shared/ai-branding/identity'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import {
  formatInputOutputPrice,
  formatTokenCount,
  formatUtcDate,
  isCatalogModelKey,
  isDeprecatedModel,
  isNewModel,
} from './format'
import type { ModelHoverSummary } from './types'

type SummaryCacheEntry =
  | { status: 'found'; data: ModelHoverSummary }
  | { status: 'not-found' }

const summaryCache = new Map<string, SummaryCacheEntry>()
const inflightRequests = new Map<string, Promise<SummaryCacheEntry | null>>()

export function clearModelSummaryCache() {
  summaryCache.clear()
  inflightRequests.clear()
}

async function fetchModelSummary(
  modelKey: string
): Promise<SummaryCacheEntry | null> {
  if (!isCatalogModelKey(modelKey)) return { status: 'not-found' }

  const cached = summaryCache.get(modelKey)
  if (cached) return cached

  const existing = inflightRequests.get(modelKey)
  if (existing) return existing

  const promise = (async (): Promise<SummaryCacheEntry | null> => {
    try {
      const response = await fetch(
        `/api/ai-catalog/models/${encodeURIComponent(modelKey)}/summary`,
        { credentials: 'same-origin' }
      )
      if (response.status === 404) {
        const entry: SummaryCacheEntry = { status: 'not-found' }
        summaryCache.set(modelKey, entry)
        return entry
      }
      if (!response.ok) return null
      const payload = (await response.json()) as {
        data?: ModelHoverSummary | null
      }
      if (!payload?.data) return null
      const entry: SummaryCacheEntry = { status: 'found', data: payload.data }
      summaryCache.set(modelKey, entry)
      return entry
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
  notFound,
  onNavigate,
}: {
  modelKey: string
  fallbackName?: string | null
  fallbackIconKey?: string | null
  summary: ModelHoverSummary | null
  loading: boolean
  failed: boolean
  notFound: boolean
  onNavigate?: () => void
}) {
  const canonicalKey = summary?.model.key ?? modelKey
  const modelHref = `/runs/ai-catalog/models/${encodeURIComponent(canonicalKey)}`

  if (loading && !summary) {
    const loadingIconKey =
      resolveModelLogoKey({
        model: modelKey,
        iconKey: fallbackIconKey?.trim().startsWith('models/')
          ? fallbackIconKey
          : null,
      }) ??
      resolveModelLogoKey({
        model: fallbackName,
        iconKey: fallbackIconKey,
      })
    return (
      <div className="flex flex-col gap-3" data-testid="model-hover-loading">
        <div className="flex items-center gap-2">
          {loadingIconKey ? (
            <AiBrandIcon
              iconKey={loadingIconKey}
              name={fallbackName ?? modelKey}
              size={20}
            />
          ) : null}
          <span className="text-fg text-small font-medium">
            {fallbackName ?? modelKey}
          </span>
        </div>
        <Skeleton className="h-20 w-full" />
      </div>
    )
  }

  if (notFound && !summary) {
    return (
      <div className="flex flex-col gap-1.5">
        <p className="text-fg text-small font-medium break-words">
          {fallbackName ?? modelKey}
        </p>
        <p className="text-fg-muted text-caption">
          Not in the AI catalogue.
        </p>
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
  const dataIconKey = data?.model.iconKey
  const iconKey =
    resolveModelLogoKey({
      model: data?.model.key ?? modelKey,
      iconKey: dataIconKey?.trim().startsWith('models/') ? dataIconKey : null,
    }) ??
    resolveModelLogoKey({
      model: data?.model.name ?? fallbackName,
      developerLogoKey: data?.model.developerLogoKey,
      iconKey: dataIconKey ?? fallbackIconKey,
    })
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
        {iconKey ? (
          <AiBrandIcon
            iconKey={iconKey}
            name={name}
            size={20}
            className="mt-0.5"
          />
        ) : null}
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
    notFound: boolean
  }>({
    key: modelKey,
    summary: null,
    loading: false,
    failed: false,
    notFound: false,
  })
  const lastPointerTypeRef = React.useRef<string | null>(null)

  const canLinkToCatalog = isCatalogModelKey(modelKey)
  const cachedEntry = canLinkToCatalog ? summaryCache.get(modelKey) : undefined
  const cachedSummary =
    cachedEntry?.status === 'found' ? cachedEntry.data : null
  const summary =
    cachedSummary ?? (fetched.key === modelKey ? fetched.summary : null)
  const loading = fetched.key === modelKey ? fetched.loading : false
  const notFound =
    !canLinkToCatalog ||
    cachedEntry?.status === 'not-found' ||
    (fetched.key === modelKey ? fetched.notFound : false)
  const failed =
    !notFound && (fetched.key === modelKey ? fetched.failed : false)

  const ensureLoaded = React.useCallback(() => {
    if (!isCatalogModelKey(modelKey)) return
    const cached = summaryCache.get(modelKey)
    if (cached) {
      setFetched({
        key: modelKey,
        summary: cached.status === 'found' ? cached.data : null,
        loading: false,
        failed: false,
        notFound: cached.status === 'not-found',
      })
      return
    }
    setFetched({
      key: modelKey,
      summary: null,
      loading: true,
      failed: false,
      notFound: false,
    })
    void fetchModelSummary(modelKey).then((entry) => {
      if (entry?.status === 'found') {
        setFetched({
          key: modelKey,
          summary: entry.data,
          loading: false,
          failed: false,
          notFound: false,
        })
      } else if (entry?.status === 'not-found') {
        setFetched({
          key: modelKey,
          summary: null,
          loading: false,
          failed: false,
          notFound: true,
        })
      } else {
        setFetched({
          key: modelKey,
          summary: null,
          loading: false,
          failed: true,
          notFound: false,
        })
      }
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

  if (!canLinkToCatalog) {
    return <span className={className}>{children}</span>
  }

  const resolvedHref = summary?.model.key
    ? `/runs/ai-catalog/models/${encodeURIComponent(summary.model.key)}`
    : href

  return (
    <>
      <HoverCard open={hoverOpen} onOpenChange={handleOpenChange}>
        <HoverCardTrigger
          delay={200}
          closeDelay={150}
          render={
            notFound ? (
              <span className={className} />
            ) : (
              <Link
                href={resolvedHref}
                onPointerDown={handlePointerDown}
                onClick={handleClick}
                className={className}
              />
            )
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
            notFound={notFound}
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
            notFound={notFound}
            onNavigate={() => setSheetOpen(false)}
          />
        </SheetContent>
      </Sheet>
    </>
  )
}
