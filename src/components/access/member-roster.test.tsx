import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MemberRoster } from './member-roster.js'
import type { OrgMember } from './member-types.js'
const member: OrgMember = {
  object: 'organization_member',
  id: 'mem/one',
  user_id: 'usr_1',
  role: 'member',
  role_id: null,
  position: null,
  status: 'suspended',
  first_name: 'Ada',
  last_name: 'Lovelace',
  email: 'ada@example.com',
  avatar: null,
  created_at: 1,
}
describe('MemberRoster', () => {
  it('keeps the full roster columns and encodes member links', () => {
    render(
      <MemberRoster
        baseHref="/settings/users"
        rows={[member]}
        selectedId={null}
      />
    )
    expect(
      screen.getAllByRole('columnheader').map((item) => item.textContent)
    ).toEqual(['Member', 'Email', 'Position', 'Role', 'Status'])
    expect(
      screen.getByRole('link', { name: 'View user Ada Lovelace' })
    ).toHaveAttribute('href', '/settings/users/mem%2Fone')
    expect(screen.getByText('suspended')).toBeInTheDocument()
  })
  it('shows a selected condensed row with status', () => {
    render(
      <MemberRoster
        baseHref="/settings/users"
        rows={[member]}
        selectedId="mem/one"
      />
    )
    expect(
      screen.getByRole('link', { name: 'View user Ada Lovelace' })
    ).toHaveAttribute('aria-current', 'true')
    expect(screen.getByText('suspended')).toBeInTheDocument()
  })
})
