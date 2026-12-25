'use client'

import { PostSubmitButton } from '@/design-system/primitives/post-submit-button'

type FollowButtonProps = {
  following: boolean
  action: string
}

export function FollowButton({ following, action }: FollowButtonProps) {
  return (
    <form action={action} method="post">
      <input type="hidden" name="following" value={String(!following)} />
      <PostSubmitButton variant="outline" aria-pressed={following}>
        {following ? 'Following' : 'Follow'}
      </PostSubmitButton>
    </form>
  )
}
