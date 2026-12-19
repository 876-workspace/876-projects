'use client'

import { useEffect } from 'react'

/**
 * What happens when a new worker has installed. `reload` (the default) lets
 * the worker take over at once and reloads the page; `prompt` leaves it
 * waiting and announces it through `subscribeToWorkerUpdate`, so the app can
 * ask before reloading.
 */
export type WorkerUpdateMode = 'reload' | 'prompt'

/**
 * What happens when the browser comes back online. `reload` (the default)
 * reloads the page; `notify` does nothing here and leaves the app to show its
 * own offline state, so unsaved input survives a network blip.
 */
export type OnlineMode = 'reload' | 'notify'

/** A waiting worker; `apply()` asks it to take over, then the page reloads. */
export type WorkerUpdate = { apply: () => void }

type UpdateListener = (update: WorkerUpdate | null) => void

let pendingUpdate: WorkerUpdate | null = null
const updateListeners = new Set<UpdateListener>()

function announceUpdate(update: WorkerUpdate | null) {
  pendingUpdate = update
  for (const listener of updateListeners) listener(update)
}

/**
 * Calls `listener` with the waiting worker when one is ready in `prompt`
 * mode, and at once when one is already waiting. Returns the unsubscribe.
 */
export function subscribeToWorkerUpdate(listener: UpdateListener): () => void {
  updateListeners.add(listener)
  if (pendingUpdate) listener(pendingUpdate)
  return () => {
    updateListeners.delete(listener)
  }
}

export function ServiceWorkerRegistration({
  updateMode = 'reload',
  onlineMode = 'reload',
}: {
  updateMode?: WorkerUpdateMode
  onlineMode?: OnlineMode
} = {}) {
  useEffect(() => {
    const reloadWhenBackOnline = () => window.location.reload()
    if (onlineMode === 'reload')
      window.addEventListener('online', reloadWhenBackOnline)
    const removeOnlineListener = () => {
      if (onlineMode === 'reload')
        window.removeEventListener('online', reloadWhenBackOnline)
    }

    const shouldRegister =
      process.env.NODE_ENV === 'production' ||
      process.env.NEXT_PUBLIC_PWA_TEST === '1'

    if ('serviceWorker' in navigator && shouldRegister) {
      const container = navigator.serviceWorker
      let reloadedForWorkerUpdate = false
      // In prompt mode the first install also changes the controller
      // (`clientsClaim`); only a takeover the user asked for reloads.
      let updateRequested = updateMode === 'reload'
      const reloadForWorkerUpdate = () => {
        if (reloadedForWorkerUpdate || !updateRequested) return

        reloadedForWorkerUpdate = true
        window.location.reload()
      }

      const offer = (worker: ServiceWorker) => {
        // No controller means this is the first install, not an update.
        if (!container.controller) return
        announceUpdate({
          apply: () => {
            announceUpdate(null)
            updateRequested = true
            worker.postMessage({ type: 'SKIP_WAITING' })
          },
        })
      }

      const watch = (registration: ServiceWorkerRegistration | undefined) => {
        if (!registration || updateMode !== 'prompt') return
        if (registration.waiting) offer(registration.waiting)
        registration.addEventListener?.('updatefound', () => {
          const installing = registration.installing
          installing?.addEventListener('statechange', () => {
            if (installing.state === 'installed') offer(installing)
          })
        })
      }

      container.addEventListener('controllerchange', reloadForWorkerUpdate)
      void Promise.resolve(container.register('/sw.js', { scope: '/' })).then(
        watch,
        () => undefined
      )

      return () => {
        removeOnlineListener()
        container.removeEventListener('controllerchange', reloadForWorkerUpdate)
      }
    }

    if ('serviceWorker' in navigator) {
      // A development service worker can retain application assets from an
      // earlier compile. Remove registrations and caches so local hydration
      // always uses the current development build.
      void Promise.all([
        navigator.serviceWorker.getRegistrations(),
        'caches' in globalThis ? caches.keys() : Promise.resolve([]),
      ]).then(async ([registrations, cacheKeys]) => {
        if (registrations.length === 0 && cacheKeys.length === 0) return

        await Promise.all([
          ...registrations.map((registration) => registration.unregister()),
          ...cacheKeys.map((key) => caches.delete(key)),
        ])
        window.location.reload()
      })
    }

    return removeOnlineListener
  }, [updateMode, onlineMode])

  return null
}
