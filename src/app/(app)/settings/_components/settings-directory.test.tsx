import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { resolveSettingsNav } from '../_lib/resolve-settings-nav'
import { SettingsDirectory } from './settings-directory'

it('filters only authorized categories and supports keyword search and clearing', () => {
  const groups = resolveSettingsNav({
    subject: { userId: 'usr_1' }, modules: ['projects', 'issues'],
    permissions: ['projects.view', 'settings.view'], features: [], experiments: {},
  })
  render(<SettingsDirectory groups={groups} />)
  const search = screen.getByRole('searchbox', { name: 'Search settings' })
  expect(screen.getByRole('heading', { name: 'Personal' })).toBeVisible()
  expect(screen.queryByRole('link', { name: 'GitHub issue tracking' })).toBeNull()
  fireEvent.change(search, { target: { value: ' personal MENTIONS ' } })
  expect(screen.getByRole('link', { name: 'Notifications' })).toHaveAttribute('href', '/settings/notifications')
  expect(screen.queryByRole('link', { name: 'Agents' })).toBeNull()
  expect(screen.getByRole('status')).toHaveTextContent('1 setting found')
  fireEvent.change(search, { target: { value: 'github' } })
  expect(screen.getByText('No settings match your search.')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
  expect(screen.getByRole('link', { name: 'Agents' })).toBeVisible()
})
