import { UserAvatar } from '@/components/ui/components/user-avatar'
import type { OrgMember } from '@/types/users'

/** A member's mark: the same avatar a person has everywhere. */
export function MemberAvatar({
  member,
  size = 'md',
}: {
  member: Pick<OrgMember, 'avatar' | 'first_name' | 'last_name' | 'email'>
  size?: 'sm' | 'md' | 'lg'
}) {
  return (
    <span aria-hidden="true" className="flex shrink-0">
      <UserAvatar
        name={[member.first_name, member.last_name].filter(Boolean).join(' ')}
        email={member.email}
        imageUrl={member.avatar}
        size={size}
      />
    </span>
  )
}
