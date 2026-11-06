'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { followsClient } from '@/lib/client/collaboration'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsMenuItem } from '@/design-system/primitives/projects-menu'
import type { FollowSubjectType } from '@/types/collaboration'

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
      setError(result.error?.message ?? 'The follow setting could not be updated.')
      return
    }
    setFollowing(result.data.following)
    router.refresh()
  }

  if (menuItem) {
    return (
      <ProjectsMenuItem
        disabled={pending}
        onClick={() => void toggle()}
        className={className}
      >
        {error ?? (pending ? 'Updating…' : following ? 'Unfollow' : 'Follow')}
      </ProjectsMenuItem>
    )
  }

  return (
    <span>
      <ProjectsButton
        type="button"
        variant="secondary"
        aria-pressed={following}
        disabled={pending}
        onClick={toggle}
        className={className}
      >
        {pending ? 'Updating…' : following ? 'Following' : 'Follow'}
      </ProjectsButton>
      {error ? <span role="alert">{error}</span> : null}
    </span>
  )
}
