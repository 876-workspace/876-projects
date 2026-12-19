'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState, useSyncExternalStore } from 'react'

import { Button } from '@/design-system/primitives/button'

/** How long "Back online" stays after the connection returns. */
export const BACK_ONLINE_MS = 6000

function subscribeToConnection(onChange: () => void): () => void {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

/**
 * A banner under the top bar while the browser is offline. Console does not
 * reload when the connection returns (the root layout registers the worker
 * with `onlineMode="notify"`), so typed input survives; instead the banner
 * turns into "Back online" with a Refresh that re-fetches the page's data.
 */
export function OfflineBanner() {
  const router = useRouter()
  const online = useSyncExternalStore(
    subscribeToConnection,
    () => navigator.onLine,
    () => true
  )
  const [backOnline, setBackOnline] = useState(false)

  useEffect(() => {
    let timer: number | undefined
    const onOnline = () => {
      window.clearTimeout(timer)
      setBackOnline(true)
      timer = window.setTimeout(() => setBackOnline(false), BACK_ONLINE_MS)
    }
    const onOffline = () => {
      window.clearTimeout(timer)
      setBackOnline(false)
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  if (online && !backOnline) return null

  return (
    <OfflineBannerView
      online={online}
      onRefresh={() => {
        setBackOnline(false)
        router.refresh()
      }}
    />
  )
}

/** The banner itself: offline, or back online with Refresh. */
export function OfflineBannerView({
  online,
  onRefresh,
}: {
  online: boolean
  onRefresh: () => void
}) {
  return (
    <div
      role="status"
      data-slot="offline-banner"
      data-state={online ? 'online' : 'offline'}
      className="bg-raised text-small text-fg border-line sticky top-(--console-topbar-bottom) z-30 flex min-h-11 items-center gap-3 border-b px-4 py-2 md:top-0"
    >
      <span className="flex-1">
        {online
          ? 'Back online.'
          : 'You\u2019re offline. Changes will not be saved.'}
      </span>
      {online ? (
        <Button size="sm" variant="outline" onClick={onRefresh}>
          Refresh
        </Button>
      ) : null}
    </div>
  )
}
