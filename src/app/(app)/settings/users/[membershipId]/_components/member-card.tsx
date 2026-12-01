import Link from 'next/link'
import type { ReactNode } from 'react'

import { DetailHero } from '@/components/patterns/detail/detail-hero'
import { StatusChip } from '@/design-system/data/status-dot'
import { ProjectsTabStrip } from '@/design-system/layout/projects-tab-strip'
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
      <ProjectsTabStrip
        tabs={[
          { label: 'Overview', href: base },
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
    <DetailHero
      responsive
      className="max-sm:border-0 max-sm:bg-transparent max-sm:p-0"
      icon={<MemberAvatar member={member} size="lg" />}
      title={memberName(member)}
      titleAs="h2"
      status={
        member.status === 'active' ? undefined : (
          <StatusChip tone="warning">
            <span className="capitalize">{member.status}</span>
          </StatusChip>
        )
      }
      facts={[
        member.email ?? `@${member.user_id}`,
        member.position ?? memberRoleLabel(member.role),
      ]}
    />
  )
}
