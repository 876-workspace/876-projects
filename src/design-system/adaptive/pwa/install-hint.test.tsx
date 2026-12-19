import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const env = vi.hoisted(() => ({
  compact: true,
  display: 'browser' as 'browser' | 'standalone',
}))
vi.mock('../environment/use-size-class', () => ({
  useIsCompact: () => env.compact,
}))
vi.mock('../environment/use-environment', () => ({
  useDisplayMode: () => env.display,
}))

import {
  INSTALL_DISMISSED_KEY,
  INSTALL_VISITS_KEY,
  InstallHint,
  isIosSafari,
  resetInstallHint,
} from './install-hint'

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

function useAgent(agent: string) {
  Object.defineProperty(navigator, 'userAgent', {
    value: agent,
    configurable: true,
  })
}

beforeEach(() => {
  resetInstallHint()
  window.localStorage.clear()
  window.sessionStorage.clear()
  env.compact = true
  env.display = 'browser'
  useAgent(IPHONE)
})

afterEach(() => {
  cleanup()
  Reflect.deleteProperty(navigator, 'userAgent')
})

describe('InstallHint', () => {
  it('waits for the second visit', () => {
    render(<InstallHint />)
    expect(screen.queryByRole('heading')).toBeNull()
    expect(window.localStorage.getItem(INSTALL_VISITS_KEY)).toBe('1')
  })

  it('shows the Share steps on iOS Safari from the second visit', () => {
    window.localStorage.setItem(INSTALL_VISITS_KEY, '1')
    render(<InstallHint />)
    expect(
      screen.getByRole('heading', { name: 'Add Projects to your Home Screen' })
    ).toBeInTheDocument()
    expect(screen.getByText(/Add to Home Screen\./)).toBeInTheDocument()
  })

  it('remembers Not now for 30 days', () => {
    window.localStorage.setItem(INSTALL_VISITS_KEY, '3')
    render(<InstallHint />)
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('heading')).toBeNull()
    expect(window.localStorage.getItem(INSTALL_DISMISSED_KEY)).not.toBeNull()

    cleanup()
    resetInstallHint()
    window.sessionStorage.clear()
    render(<InstallHint />)
    expect(screen.queryByRole('heading')).toBeNull()
  })

  it('is never shown in the installed app or on a wide screen', () => {
    window.localStorage.setItem(INSTALL_VISITS_KEY, '5')
    env.display = 'standalone'
    const { unmount } = render(<InstallHint />)
    expect(screen.queryByRole('heading')).toBeNull()
    unmount()
    env.display = 'browser'
    env.compact = false
    render(<InstallHint />)
    expect(screen.queryByRole('heading')).toBeNull()
  })

  it('tells iOS Safari from other iPhone browsers', () => {
    expect(isIosSafari(IPHONE)).toBe(true)
    expect(isIosSafari(IPHONE.replace('Version/18.0', 'CriOS/131.0'))).toBe(
      false
    )
    expect(
      isIosSafari(
        'Mozilla/5.0 (Linux; Android 15) Chrome/131.0 Mobile Safari/537.36'
      )
    ).toBe(false)
  })
})
