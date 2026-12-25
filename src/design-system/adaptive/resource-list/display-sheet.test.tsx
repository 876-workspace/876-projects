// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ActionCommandsProvider } from '../actions/action-commands'
import { DisplaySheet } from './display-sheet'

vi.mock('next/navigation', () => ({
  usePathname: () => '/users',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}))

function setWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: width,
  })
}

afterEach(() => {
  cleanup()
  setWidth(1024)
})

describe('DisplaySheet', () => {
  function renderSheet() {
    const onDensity = vi.fn()
    render(
      <ActionCommandsProvider>
        <DisplaySheet
          resource="console.users"
          open
          onOpenChange={() => {}}
          layout={{ value: 'table' }}
          density={{ value: 'comfortable', onChange: onDensity }}
          columns={{
            options: [{ id: 'email', label: 'Email' }],
            value: ['email'],
            onChange: () => {},
          }}
          actions={[
            {
              id: 'users.export',
              label: 'Export',
              placement: 'secondary',
              kind: 'link',
              href: '/users/export',
            },
          ]}
        />
      </ActionCommandsProvider>
    )
    return { onDensity }
  }

  it('leaves layout and columns out on compact, where lists are rows', async () => {
    setWidth(390)
    renderSheet()
    // On compact the inspector is a sheet, loaded on first open.
    expect(await screen.findByText('Density')).toBeInTheDocument()
    expect(screen.queryByText('Columns')).toBeNull()
    expect(screen.queryByText('Layout')).toBeNull()
    expect(screen.getByRole('button', { name: 'Export' })).toBeInTheDocument()
  })
})
