import { AppAccessSummary } from '@/components/access/app-access-summary'
import type { AccessAppEntry } from '@/components/access/types'

import {
  formatMemberDate,
  memberName,
  memberRoleLabel,
} from '../../_lib/member-utils.js'
import type { OrgMember } from '@/types/users'
import { FactRail, FactRow } from '@/design-system/layout/detail-fact-rail'
import type { SerializedTeam } from '@876/projects/teams'
import { PersonTeamMemberships } from '@/features/projects/components/person-team-memberships'
import { MemberRoleActions } from '../../_components/member-role-actions.js'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'

type PersonTeam = {
  id: string
  name: string
  key: string
  role: 'owner' | 'member'
  sources: { sourceType: string; sourceId: string }[]
}
type EmployeeProfileView = {
  employee_number: string | null
  job_title: string | null
  department_id: string | null
  location_id: string | null
  manager_membership_id: string | null
  employment_type: string | null
  employment_status: string
  start_date: number | null
}

function Section({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

export function MemberOverview({
  member,
  profile,
  employeeError,
  accessError,
  members,
  accessEntries,
  teamMemberships = [],
  manageableTeams = [],
  teamManagementError = null,
  membershipId = member.id,
  showTeams = false,
  canManageMembers = false,
  viewerMembershipId = null,
}: {
  member: OrgMember
  profile: EmployeeProfileView | null
  employeeError: { code: string; message: string } | null
  accessError: { code: string; message: string } | null
  members: OrgMember[]
  accessEntries: AccessAppEntry[]
  teamMemberships?: PersonTeam[]
  manageableTeams?: SerializedTeam[]
  teamManagementError?: { code: string; message: string } | null
  membershipId?: string
  showTeams?: boolean
  canManageMembers?: boolean
  viewerMembershipId?: string | null
}) {
  const manager = profile?.manager_membership_id
    ? members.find(
        (candidate) => candidate.id === profile.manager_membership_id
      )
    : null
  return (
    <div className="flex flex-col gap-8">
      <Section title="Profile">
        <FactRail>
          <FactRow label="Name">{memberName(member)}</FactRow>
          <FactRow label="Email">{member.email ?? '—'}</FactRow>
          <FactRow label="Organization role">
            {memberRoleLabel(member.role)}
          </FactRow>
          <FactRow label="Status">
            <span className="capitalize">{member.status}</span>
          </FactRow>
          <FactRow label="Member since">
            {formatMemberDate(member.created_at)}
          </FactRow>
          <FactRow label="Membership ID">
            <span className="font-mono">{member.id}</span>
          </FactRow>
          {canManageMembers ? (
            <FactRow label="Manage membership">
              <MemberRoleActions
                member={member}
                isSelf={member.id === viewerMembershipId}
              />
            </FactRow>
          ) : null}
        </FactRail>
      </Section>
      {employeeError ? (
        <Callout
          tone="negative"
          role="alert"
          label="Employment details could not be loaded"
        >
          {employeeError.message}
        </Callout>
      ) : profile ? (
        <Section title="Employment">
          <FactRail>
            {profile.employee_number ? (
              <FactRow label="Employee number">
                {profile.employee_number}
              </FactRow>
            ) : null}
            {profile.job_title ? (
              <FactRow label="Job title">{profile.job_title}</FactRow>
            ) : null}
            {profile.department_id ? (
              <FactRow label="Department">
                <span className="font-mono">{profile.department_id}</span>
              </FactRow>
            ) : null}
            {profile.location_id ? (
              <FactRow label="Location">
                <span className="font-mono">{profile.location_id}</span>
              </FactRow>
            ) : null}
            {manager ? (
              <FactRow label="Manager">{memberName(manager)}</FactRow>
            ) : null}
            {profile.employment_type ? (
              <FactRow label="Employment type">
                {profile.employment_type}
              </FactRow>
            ) : null}
            {profile.employment_status ? (
              <FactRow label="Employment status">
                {profile.employment_status}
              </FactRow>
            ) : null}
            {profile.start_date ? (
              <FactRow label="Start date">
                {formatMemberDate(profile.start_date)}
              </FactRow>
            ) : null}
          </FactRail>
        </Section>
      ) : null}
      {showTeams ? (
        <Section title="Projects access">
          {teamManagementError ? (
            <Callout
              tone="negative"
              role="alert"
              label="Team membership could not be loaded"
            >
              {teamManagementError.message}
            </Callout>
          ) : (
            <PersonTeamMemberships
              membershipId={membershipId}
              teams={teamMemberships}
              manageableTeams={manageableTeams}
              canEdit={true}
            />
          )}
        </Section>
      ) : null}
      <Section title="App access">
        {accessError ? (
          <Callout
            tone="negative"
            role="alert"
            label="App access could not be loaded"
          >
            {accessError.message}
          </Callout>
        ) : (
          <AppAccessSummary entries={accessEntries} />
        )}
      </Section>
    </div>
  )
}
