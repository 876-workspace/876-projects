'use client'

import { Spinner } from '@/components/ui/components/spinner'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { followsClient } from '@/lib/client/collaboration'
import type { FollowSubjectType } from '@/types/collaboration'
import { DropdownMenuItem } from '@/design-system/overlays/dropdown-menu'
import { Button } from '@/design-system/primitives/button'

type FollowButtonProps = {
  subjectType: FollowSubjectType
  subjectId: string
  initialFollowing: boolean
  menuItem?: boolean
  className?: string
}

/**
 * Personal follow switch for a project, goal, or work item.
 *
 * Follows drive notifications, so this is per-user state: the acting user
 * always comes from the session in the route handler, never from the
 * browser payload.
 */
export function FollowButton({
  subjectType,
  subjectId,
  initialFollowing,
  menuItem = false,
  className,
}: FollowButtonProps) {
  const router = useRouter()
  const [following, setFollowing] = useState(initialFollowing)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function toggle() {
    if (pending) return
    setPending(true)
    setError(null)
    const result = await followsClient.setFollowed(
      subjectType,
      subjectId,
      !following
    )
    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error?.message ?? 'The follow setting could not be updated.'
      )
      return
    }
    setFollowing(result.data.following)
    router.refresh()
  }

  if (menuItem) {
    return (
      <DropdownMenuItem
        disabled={pending}
        onClick={() => void toggle()}
        className={className}
      >
        {pending ? <Spinner decorative /> : null}
        {error ?? (following ? 'Unfollow' : 'Follow')}
      </DropdownMenuItem>
    )
  }

  return (
    <span>
      <Button
        type="button"
        variant="secondary"
        aria-pressed={following}
        loading={pending}
        onClick={toggle}
        className={className}
      >
        {following ? 'Following' : 'Follow'}
      </Button>
      {error ? <span role="alert">{error}</span> : null}
    </span>
  )
}
