import { AppAccessSummary } from '@/components/access/app-access-summary'
import type { AccessAppEntry } from '@/components/access/types'

import {
  formatMemberDate,
  memberName,
  memberRoleLabel,
} from '../../_lib/member-utils.js'
import type { OrgMember } from '@/types/users'
import { FactList, FactRow } from '@/design-system/data/fact-row'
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
        <FactList>
          <FactRow label="Name" value={memberName(member)} />
          <FactRow label="Email" value={member.email ?? '—'} />
          <FactRow
            label="Organization role"
            value={memberRoleLabel(member.role)}
          />
          <FactRow
            label="Status"
            value={<span className="capitalize">{member.status}</span>}
          />
          <FactRow
            label="Member since"
            value={formatMemberDate(member.created_at)}
          />
          <FactRow label="Membership ID" value={member.id} mono />
          {canManageMembers ? (
            <FactRow
              label="Manage membership"
              value={
                <MemberRoleActions
                  member={member}
                  isSelf={member.id === viewerMembershipId}
                />
              }
            />
          ) : null}
        </FactList>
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
          <FactList>
            {profile.employee_number ? (
              <FactRow
                label="Employee number"
                value={profile.employee_number}
              />
            ) : null}
            {profile.job_title ? (
              <FactRow label="Job title" value={profile.job_title} />
            ) : null}
            {profile.department_id ? (
              <FactRow label="Department" value={profile.department_id} mono />
            ) : null}
            {profile.location_id ? (
              <FactRow label="Location" value={profile.location_id} mono />
            ) : null}
            {manager ? (
              <FactRow label="Manager" value={memberName(manager)} />
            ) : null}
            {profile.employment_type ? (
              <FactRow
                label="Employment type"
                value={profile.employment_type}
              />
            ) : null}
            {profile.employment_status ? (
              <FactRow
                label="Employment status"
                value={profile.employment_status}
              />
            ) : null}
            {profile.start_date ? (
              <FactRow
                label="Start date"
                value={formatMemberDate(profile.start_date)}
              />
            ) : null}
          </FactList>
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
