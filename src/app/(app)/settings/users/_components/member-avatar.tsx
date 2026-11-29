import type { OrgMember } from '@/types/users'

import { memberInitials } from '../_lib/member-utils.js'

/** Projects-owned member avatar: photo with initial fallback. */
export function MemberAvatar({
  member,
  size = 'md',
}: {
  member: Pick<OrgMember, 'avatar' | 'first_name' | 'last_name' | 'email'>
  size?: 'sm' | 'md' | 'lg'
}) {
  const sizes = {
    sm: 'size-6 text-[10px]',
    md: 'size-8 text-xs',
    lg: 'size-11 text-sm',
  }
  return (
    <span
      className={`bg-surface-2 text-fg-muted relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-medium ${sizes[size]}`}
      aria-hidden="true"
    >
      {member.avatar ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={member.avatar}
          alt=""
          className="absolute inset-0 size-full object-cover"
        />
      ) : null}
      {memberInitials(member)}
    </span>
  )
}
