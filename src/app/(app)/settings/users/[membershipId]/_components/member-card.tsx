import Link from 'next/link'
import type { ReactNode } from 'react'

import { StatusDot } from '@/design-system/data/status-dot'
import { ProjectsTabStrip } from '@/design-system/layout/projects-tab-strip'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { memberName } from '../../_lib/member-utils.js'
import type { OrgMember } from '@/types/users'

import { MemberAvatar } from '../../_components/member-avatar.js'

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
      <ProjectsCard>{header}</ProjectsCard>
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
    <header className="flex items-start gap-3">
      <MemberAvatar member={member} size="lg" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-fg text-heading font-medium">
            {memberName(member)}
          </h2>
          <StatusDot tone={member.status === 'active' ? 'positive' : 'warning'}>
            <span className="capitalize">{member.status}</span>
          </StatusDot>
        </div>
        <p className="text-fg-muted text-small mt-0.5 truncate">
          {member.email ?? `@${member.user_id}`}
        </p>
      </div>
    </header>
  )
}
