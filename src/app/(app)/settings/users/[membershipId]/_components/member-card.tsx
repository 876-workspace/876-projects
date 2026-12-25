import type { ReactNode } from 'react'

import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import { Badge } from '@/design-system/primitives/badge'
import { RecordSectionTabs } from '@/features/records/record-section-tabs'
import { RecordStepper } from '@/features/records/record-stepper'
import { memberName, memberRoleLabel } from '../../_lib/member-utils.js'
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
    <RecordDetail.Root aria-label="User details" className="min-w-0">
      <RecordStepper
        recordId={membershipId}
        basePath="/settings/users"
        listLabel="Users"
        noun="user"
      />
      {header}
      <RecordSectionTabs
        label="User sections"
        tabs={[
          { label: 'Overview', href: base, icon: 'overview', exact: true },
          { label: 'App access', href: `${base}/access`, icon: 'software' },
          {
            label: 'Permissions',
            href: `${base}/permissions`,
            icon: 'verification',
          },
        ]}
      />
      <RecordDetail.Content>{children}</RecordDetail.Content>
    </RecordDetail.Root>
  )
}

export function MemberCardHeader({ member }: { member: OrgMember }) {
  return (
    <>
      <RecordDetail.Header
        media={<MemberAvatar member={member} size="lg" />}
        title={memberName(member)}
        titleMark={{ kind: 'user', imageUrl: member.avatar }}
        meta={[
          member.status === 'active' ? undefined : (
            <Badge key="status" tone="warning">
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
