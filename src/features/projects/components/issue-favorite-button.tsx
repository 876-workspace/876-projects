'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Star } from '@/components/ui/icons'
import { request } from '@/lib/client/request'
import { cn } from '@/lib/utils'

export function IssueFavoriteButton({
  issueId,
  favorite,
  sidebar = false,
  issueTitle,
}: {
  issueId: string
  favorite: boolean
  sidebar?: boolean
  issueTitle?: string
}) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [refreshing, refresh] = useTransition()
  const [error, setError] = useState('')
  const label = issueTitle
    ? `Remove ${issueTitle} from Favorites`
    : favorite
      ? 'Remove from Favorites'
      : 'Add to Favorites'

  async function change() {
    if (saving || refreshing) return
    setSaving(true)
    setError('')
    try {
      const reply = await request<{ favorite: boolean }>(
        '/api/issue-favorites',
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ issueId, favorite: !favorite }),
        }
      )
      if (reply.data) refresh(() => router.refresh())
      else setError(reply.error?.message ?? 'Favorites could not be saved.')
    } catch {
      setError('Favorites could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      <button
        type="button"
        aria-label={label}
        aria-pressed={favorite}
        title={label}
        disabled={saving || refreshing}
        onClick={() => void change()}
        className={cn(
          'text-fg-muted hover:text-fg focus-visible:outline-info inline-flex shrink-0 items-center justify-center rounded-md outline-offset-2 disabled:opacity-60',
          sidebar
            ? 'size-7'
            : 'border-line bg-raised hover:bg-filled size-8 border'
        )}
      >
        <Star
          className={cn('size-4', favorite && 'fill-current')}
          aria-hidden="true"
        />
      </button>
      {error && (
        <span role="alert" className="text-bad text-xs">
          {error}
        </span>
      )}
    </span>
  )
}
