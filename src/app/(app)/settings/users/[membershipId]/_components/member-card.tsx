import Link from 'next/link'
import type { ReactNode } from 'react'

import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import { Badge } from '@/design-system/primitives/badge'
import { RouteTabs } from '@/design-system/data/route-tabs'
import { memberName, memberRoleLabel } from '../../_lib/member-utils.js'
import type { OrgMember } from '@/types/users'

import { MemberAvatar } from '../../_components/member-avatar.js'
import { Card, CardContent } from '@/design-system/data/card'

export function MemberCard({
  membershipId,
  header,
  children,
}: {
  membershipId: string
  header: ReactNode
  children: ReactNode
}) {
  const base = `/settings/users/${encodeURIComponent(membershipId)}`
  return (
    <section aria-label="User details" className="flex min-w-0 flex-col gap-4">
      <Link
        href="/settings/users"
        className="focus-visible:outline-info text-caption w-fit rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 lg:hidden"
      >
        ← Users
      </Link>
      <Card>
        <CardContent>{header}</CardContent>
      </Card>
      <RouteTabs
        tabs={[
          { label: 'Overview', href: base, exact: true },
          { label: 'App access', href: `${base}/access` },
          { label: 'Permissions', href: `${base}/permissions` },
        ]}
      />
      {children}
    </section>
  )
}

export function MemberCardHeader({ member }: { member: OrgMember }) {
  return (
    <>
      <RecordDetail.Header
        className="max-sm:border-0 max-sm:bg-transparent max-sm:p-0"
        media={<MemberAvatar member={member} size="lg" />}
        title={memberName(member)}
        meta={[
          member.status === 'active' ? undefined : (
            <Badge tone="warning">
              <span className="capitalize">{member.status}</span>
            </Badge>
          ),
          member.email ?? `@${member.user_id}`,
          member.position ?? memberRoleLabel(member.role),
        ]}
      />
    </>
  )
}
