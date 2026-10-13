'use client'

import { useEffect, useRef, useState } from 'react'
import { useNow } from './use-now'
import {
  activeDeliveryScopeListSchema,
  type ActiveDeliveryScope,
} from '@876/projects/contracts'

export function livePollInterval(scopes: ActiveDeliveryScope[]) {
  if (
    scopes.some((scope) =>
      ['live', 'verifying'].includes(scope.lifecycle?.state ?? '')
    )
  )
    return 5_000
  if (
    scopes.some((scope) =>
      ['handoff', 'waiting', 'blocked', 'paused'].includes(
        scope.lifecycle?.state ?? ''
      )
    )
  )
    return 15_000
  return 30_000
}

export function useLiveDelivery(
  initialScopes: ActiveDeliveryScope[],
  generatedAt: number,
  enabled = true,
  includeAttention = false
) {
  const [scopes, setScopes] = useState(initialScopes)
  const [seed, setSeed] = useState({ scopes: initialScopes, generatedAt })
  if (seed.scopes !== initialScopes && generatedAt > seed.generatedAt) {
    setSeed({ scopes: initialScopes, generatedAt })
    setScopes(initialScopes)
  }
  const [now, setNow] = useNow(generatedAt, enabled)
  const [failed, setFailed] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const previous = useRef(initialScopes)
  const offset = useRef(0)
  const etag = useRef<string | null>(null)
  const interval = livePollInterval(scopes)
  useEffect(() => {
    offset.current = generatedAt - Math.floor(Date.now() / 1000)
  }, [generatedAt])
  useEffect(() => {
    if (!enabled) return
    let stopped = false
    let pending = false
    let controller: AbortController | undefined
    async function refresh() {
      if (stopped || document.hidden || pending) return
      pending = true
      controller = new AbortController()
      try {
        const response = await fetch(
          `/api/delivery/active-scopes?limit=${includeAttention ? 100 : 5}${includeAttention ? '&includeAttention=true' : ''}`,
          {
            signal: controller.signal,
            headers: etag.current
              ? { 'if-none-match': etag.current }
              : undefined,
          }
        )
        if (stopped) return
        if (response.status !== 304 && !response.ok)
          throw new Error('Delivery refresh failed')
        const serverTime = Number(response.headers.get('x-server-time'))
        if (Number.isFinite(serverTime) && serverTime > 0)
          offset.current = serverTime - Math.floor(Date.now() / 1000)
        if (response.status !== 304) {
          const body: unknown = await response.json()
          const envelope = body as { data?: unknown }
          const parsed = activeDeliveryScopeListSchema.parse(envelope.data)
          if (!stopped) {
            const changed = parsed.data.filter((scope) => {
              const before = previous.current.find(
                (old) =>
                  old.scope.kind === scope.scope.kind &&
                  old.scope.id === scope.scope.id
              )
              return (
                !before ||
                (before.lifecycle?.state !== scope.lifecycle?.state &&
                  ['completed-recently', 'failed-recently'].includes(
                    scope.lifecycle?.state ?? ''
                  ))
              )
            })
            if (changed.length)
              setAnnouncement(
                changed
                  .slice(0, 3)
                  .map(
                    (scope) =>
                      `${scope.scope.title}: ${scope.lifecycle?.state === 'completed-recently' ? 'completed' : scope.lifecycle?.state === 'failed-recently' ? 'failed' : 'delivery started'}`
                  )
                  .join('. ')
              )
            previous.current = parsed.data
            setScopes(parsed.data)
          }
        }
        etag.current = response.headers.get('etag')
        if (!stopped) {
          setFailed(false)
          setNow(Math.floor(Date.now() / 1000) + offset.current)
        }
      } catch {
        if (!stopped && !controller.signal.aborted) setFailed(true)
      } finally {
        pending = false
      }
    }
    function visibility() {
      if (!document.hidden) void refresh()
    }
    const poll = window.setInterval(() => void refresh(), interval)
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('online', visibility)
    window.addEventListener('focus', visibility)
    // Returning through client navigation revalidates immediately.
    void refresh()
    return () => {
      stopped = true
      controller?.abort()
      window.clearInterval(poll)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('online', visibility)
      window.removeEventListener('focus', visibility)
    }
  }, [enabled, includeAttention, interval, setNow])
  return { scopes, now, failed, announcement }
}
