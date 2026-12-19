'use client'

import { useEffect, useState } from 'react'
import {
  workspaceAnnouncementsSchema,
  type WorkspaceAnnouncement,
} from '@876/projects/contracts'

import { AnnouncementRegion } from '@/components/ui/announcements/index'
import {
  ANNOUNCEMENT_PRIORITY,
  type Announcement,
} from '@/components/ui/announcements/types'

const REFRESH_MS = 30_000

export function toShellAnnouncements(
  rows: readonly WorkspaceAnnouncement[],
  now: number
): Announcement[] {
  return rows.flatMap((row) => {
    if (
      row.startsAt > now ||
      row.withdrawnAt != null ||
      (row.endsAt != null && row.endsAt <= now)
    )
      return []
    return [
      {
        id: 'workspace:' + row.id,
        tone: row.tone,
        ...(row.title ? { title: row.title } : {}),
        message: row.message,
        dismissible: row.dismissible,
        priority: ANNOUNCEMENT_PRIORITY.editorial,
      },
    ]
  })
}

export function WorkspaceAnnouncementRegion() {
  const [rows, setRows] = useState<WorkspaceAnnouncement[]>([])
  const [now, setNow] = useState(0)

  useEffect(() => {
    let controller: AbortController | undefined
    const refresh = async () => {
      setNow(Math.floor(Date.now() / 1000))
      if (document.visibilityState !== 'visible') return
      controller?.abort()
      const current = new AbortController()
      controller = current
      try {
        const response = await fetch('/api/workspace-announcements/visible', {
          cache: 'no-store',
          signal: current.signal,
        })
        const payload = response.ok ? await response.json() : null
        const parsed = workspaceAnnouncementsSchema.safeParse(payload?.data)
        if (!current.signal.aborted) {
          setNow(Math.floor(Date.now() / 1000))
          setRows(parsed.success ? parsed.data : [])
        }
      } catch {
        // Editorial announcements must never interfere with navigation, and
        // the existing region still reports offline/update status.
        if (!current.signal.aborted) setRows([])
      }
    }
    void refresh()
    const interval = window.setInterval(refresh, REFRESH_MS)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('online', refresh)
    return () => {
      controller?.abort()
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('online', refresh)
    }
  }, [])

  // The update toast (UpdatePrompt) and the offline banner (OfflineBanner)
  // replace the region's own update and offline bars.
  return (
    <AnnouncementRegion
      announcements={toShellAnnouncements(rows, now)}
      watchUpdates={false}
      watchConnectivity={false}
    />
  )
}
