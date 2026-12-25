// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'

import type { OrgMember } from '@/types/users'
import { MemberOverview } from './member-overview.js'

const member: OrgMember = {
  object: 'organization_member',
  id: 'mem_1',
  user_id: 'usr_1',
  role: 'member',
  role_id: null,
  position: null,
  status: 'active',
  first_name: 'Ada',
  last_name: 'Lovelace',
  email: 'ada@example.com',
  avatar: null,
  created_at: 1_700_000_000,
}
const profile = {
  employee_number: 'E-100',
  job_title: 'Engineer',
  department_id: 'dept_1',
  location_id: 'loc_1',
  manager_membership_id: 'mem_2',
  employment_type: 'full-time',
  employment_status: 'active',
  start_date: 1_700_000_000,
}
function renderOverview(
  overrides: Partial<Parameters<typeof MemberOverview>[0]> = {}
) {
  return render(
    <MemberOverview
      member={member}
      members={[
        member,
        { ...member, id: 'mem_2', first_name: 'Grace', last_name: 'Hopper' },
      ]}
      profile={profile}
      employeeError={null}
      accessError={null}
      accessEntries={[]}
      {...overrides}
    />
  )
}

describe('MemberOverview', () => {
  it('resolves the manager from the member roster', () => {
    renderOverview()
    expect(screen.getByText('Grace Hopper')).toBeInTheDocument()
  })
  it('distinguishes an app access failure from an empty entitlement list', () => {
    renderOverview({
      accessError: { code: 'core/unavailable', message: 'Access unavailable.' },
    })

    expect(screen.getByText('Access unavailable.')).toBeInTheDocument()
    expect(screen.queryByText('No entitled apps')).toBeNull()
  })
})
