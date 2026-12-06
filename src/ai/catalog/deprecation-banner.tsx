'use client'

import * as React from 'react'
import type { AiCatalogDeprecation } from '@876/projects/contracts'
import { formatUtcDate } from '@/ai/catalog/format'
import { ModelName } from '@/ai/catalog/model-name'
import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'
import { deliveryClient } from '@/lib/client/delivery'

export const DISMISSED_DEPRECATIONS_STORAGE_KEY =
  '876.ai-catalog.dismissed-deprecations'
export const DISMISS_DEPRECATION_TTL_MS = 7 * 24 * 60 * 60 * 1000

type DismissedMap = Record<string, number>

function readDismissedMap(nowMs: number): DismissedMap {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(DISMISSED_DEPRECATIONS_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {}
    }
    const active: DismissedMap = {}
    for (const [key, expiresAt] of Object.entries(parsed)) {
      if (typeof expiresAt === 'number' && expiresAt > nowMs) {
        active[key] = expiresAt
      }
    }
    return active
  } catch {
    return {}
  }
}

function writeDismissedMap(map: DismissedMap): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      DISMISSED_DEPRECATIONS_STORAGE_KEY,
      JSON.stringify(map)
    )
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

export function DeprecationBanner({
  initialItems,
  nowSeconds,
  className,
}: {
  initialItems?: readonly AiCatalogDeprecation[]
  nowSeconds?: number
  className?: string
}) {
  const [items, setItems] = React.useState<readonly AiCatalogDeprecation[]>(
    initialItems ?? []
  )
  const [dismissed, setDismissed] = React.useState<DismissedMap>({})
  const [hydrated, setHydrated] = React.useState(false)

  React.useEffect(() => {
    if (initialItems !== undefined) {
      setItems(initialItems)
    }
  }, [initialItems])

  React.useEffect(() => {
    const nowMs = nowSeconds !== undefined ? nowSeconds * 1000 : Date.now()
    setDismissed(readDismissedMap(nowMs))
    setHydrated(true)
  }, [nowSeconds])

  React.useEffect(() => {
    if (initialItems !== undefined) return
    const controller = new AbortController()
    void (async () => {
      try {
        const result = await deliveryClient.catalogDeprecations(
          controller.signal
        )
        if (!controller.signal.aborted && result.data) {
          setItems(result.data.data)
        }
      } catch {
        // Non-blocking notice: ignore transient fetch failures.
      }
    })()
    return () => controller.abort()
  }, [initialItems])

  const nowMs = nowSeconds !== undefined ? nowSeconds * 1000 : Date.now()
  const nowSec = nowSeconds ?? Math.floor(nowMs / 1000)

  const visibleItems = React.useMemo(() => {
    return items.filter((item) => {
      if (!hydrated) return true
      const expiresAt = dismissed[item.modelKey]
      return !(typeof expiresAt === 'number' && expiresAt > nowMs)
    })
  }, [items, dismissed, hydrated, nowMs])

  if (visibleItems.length === 0) return null

  function dismissModel(modelKey: string) {
    const baseMs = nowSeconds !== undefined ? nowSeconds * 1000 : Date.now()
    const next: DismissedMap = {
      ...readDismissedMap(baseMs),
      ...dismissed,
      [modelKey]: baseMs + DISMISS_DEPRECATION_TTL_MS,
    }
    setDismissed(next)
    writeDismissedMap(next)
  }

  return (
    <Callout
      tone="amber"
      role="status"
      label="Model deprecation"
      data-testid="catalog-deprecation-banner"
      className={className}
    >
      <ul className="flex flex-col gap-2">
        {visibleItems.map((item) => {
          const retiringLater =
            item.deprecatedAt !== null && item.deprecatedAt > nowSec
          return (
            <li
              key={item.modelKey}
              className="flex flex-wrap items-center justify-between gap-2 text-sm"
            >
              <span className="min-w-0">
                <ModelName
                  modelKey={item.modelKey}
                  name={item.modelName}
                  showIcon={false}
                />{' '}
                {retiringLater
                  ? `retires on ${formatUtcDate(item.deprecatedAt)}`
                  : 'is deprecated'}
                {item.replacementModelKey ? (
                  <>
                    . Use{' '}
                    <ModelName
                      modelKey={item.replacementModelKey}
                      name={
                        item.replacementModelName ?? item.replacementModelKey
                      }
                      showIcon={false}
                    />{' '}
                    instead.
                  </>
                ) : (
                  '.'
                )}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                aria-label={`Dismiss deprecation notice for ${item.modelName}`}
                onClick={() => dismissModel(item.modelKey)}
              >
                Dismiss
              </Button>
            </li>
          )
        })}
      </ul>
    </Callout>
  )
}
