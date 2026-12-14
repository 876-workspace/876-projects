// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: async () => undefined,
  requireProjectsContext: async () => ({ orgId: 'org_1', userId: 'usr_1' }),
}))
vi.mock('@/lib/personalization/home-destination', () => ({
  loadHomeDestinations: async () => [
    { value: 'home', label: 'Home' },
    { value: 'issues', label: 'Issues' },
    { value: 'saved:view_1', label: 'My review queue' },
  ],
  readHomeDestination: async () => ({ data: { value: 'saved:view_1', revision: 4 }, error: null }),
}))
import StartPageSettings from './page'

it('submits the visible selection as the signed-in viewer with its current revision', async () => {
  const view = render(await StartPageSettings({}))
  expect(screen.getByRole('combobox', { name: 'After sign-in, open' })).toHaveValue('saved:view_1')
  const form = view.container.querySelector('form')!
  expect(form.getAttribute('action')).toBe('/api/preferences/navigation.homeDestination')
  expect(new FormData(form).get('scopeId')).toBe('usr_1')
  expect(new FormData(form).get('expectedRevision')).toBe('4')
})
