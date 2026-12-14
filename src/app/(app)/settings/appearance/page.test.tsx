// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  context: vi.fn(),
  preferences: vi.fn(),
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: mocks.access,
  requireProjectsContext: mocks.context,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { preferences: { retrieve: mocks.preferences } },
}))

import AppearanceSettings from './page.js'
import { InterfaceFontSizeMarker } from '@/components/shell/interface-font-size-marker'
import { findPreferenceDefinition } from '@876/projects/preferences'

beforeEach(() => {
  vi.resetAllMocks()
  mocks.context.mockResolvedValue({ orgId: 'org_1', userId: 'usr_1' })
  mocks.preferences.mockResolvedValue({
    data: { value: 'large', revision: 3 },
    error: null,
  })
})
afterEach(cleanup)

describe('Appearance settings', () => {
  it('renders the private current choice and submits the personal revision', async () => {
    const page = await AppearanceSettings({})
    const { container } = render(page)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'projects',
      permission: 'projects.view',
    })
    expect(mocks.preferences).toHaveBeenCalledWith(
      'org_1',
      'appearance.interfaceFontSize',
      { userId: 'usr_1' }
    )
    expect(
      screen.getByRole('combobox', { name: 'Interface font size' })
    ).toHaveValue('large')
    expect(
      screen.getAllByRole('option').map((option) => option.textContent)
    ).toEqual(['Standard', 'Large', 'Extra large'])
    expect(container.querySelector('form')).toHaveAttribute(
      'action',
      '/api/preferences/appearance.interfaceFontSize'
    )
    expect(container.querySelector('input[name=scopeType]')).toHaveValue('user')
    expect(container.querySelector('input[name=scopeId]')).toHaveValue('usr_1')
    expect(container.querySelector('input[name=expectedRevision]')).toHaveValue(
      '3'
    )
  })

  it('does not allow saving against a failed personal read', async () => {
    mocks.preferences.mockRejectedValueOnce(new Error('Not available'))
    render(await AppearanceSettings({}))
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Your font size could not be loaded.'
    )
    expect(
      screen.getByRole('button', { name: 'Save font size' })
    ).toBeDisabled()
  })

  it('provides a typed user-only preference and rejects arbitrary CSS values', () => {
    const definition = findPreferenceDefinition('appearance.interfaceFontSize')
    expect(definition).toMatchObject({
      scopes: ['user'],
      default: 'standard',
      agentVisible: false,
    })
    expect(definition?.schema.safeParse('extra-large').success).toBe(true)
    expect(definition?.schema.safeParse('500px').success).toBe(false)
  })

  it('sets only the current user’s marker and falls back cleanly to Standard', async () => {
    const large = await InterfaceFontSizeMarker({
      orgId: 'org_1',
      userId: 'usr_1',
    })
    const { container } = render(large)
    expect(
      container.querySelector('[data-projects-font-size]')
    ).toHaveAttribute('data-projects-font-size', 'large')
    mocks.preferences.mockResolvedValueOnce({
      data: { value: 'standard', revision: null },
      error: null,
    })
    expect(
      await InterfaceFontSizeMarker({ orgId: 'org_1', userId: 'usr_2' })
    ).toBeNull()
    expect(mocks.preferences).toHaveBeenLastCalledWith(
      'org_1',
      'appearance.interfaceFontSize',
      { userId: 'usr_2' }
    )
  })
})
