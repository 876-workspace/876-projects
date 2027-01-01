// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ThemeProvider, useTheme } from '@/components/ui/components/theme'
import {
  colorContrast,
  personalThemeColors,
} from '@/lib/personalization/theme-colors'

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  refresh: vi.fn(),
  error: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))
vi.mock('@/lib/client/request', () => ({ request: mocks.request }))
vi.mock('sonner', () => ({ toast: { error: mocks.error } }))
import { PersonalThemeBridge } from './personal-theme-bridge.js'

function ReadTheme() {
  const theme = useTheme()
  return (
    <>
      <p>Mode: {theme.resolvedTheme}</p>
      <button onClick={() => theme.setTheme('light')}>Light</button>
    </>
  )
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  localStorage.clear()
  document.documentElement.removeAttribute('class')
  document.documentElement.removeAttribute('style')
})

it('chooses accessible colors and rejects CSS expressions', () => {
  for (const accent of [
    '#777777',
    '#ffffff',
    '#000000',
    '#f4c542',
    '#9333ea',
  ]) {
    for (const mode of ['light', 'dark'] as const) {
      const tokens = personalThemeColors(accent, mode)!
      expect(
        colorContrast(tokens['--console-on-accent'], accent)
      ).toBeGreaterThanOrEqual(4.5)
      expect(
        colorContrast(
          tokens['--console-on-accent'],
          tokens['--console-accent-hover']
        )
      ).toBeGreaterThanOrEqual(4.5)
      expect(
        colorContrast(
          tokens['--console-accent-fg'],
          mode === 'light' ? '#dfe2e6' : '#2f3236'
        )
      ).toBeGreaterThanOrEqual(4.5)
    }
  }
  expect(personalThemeColors('var(--injected)', 'light')).toBeNull()
})

it('leaves the page background for the next load, and removes it with the theme', () => {
  const saved = () => localStorage.getItem('876:page-background')
  document.documentElement.style.background = '#111214'
  const view = render(
    <ThemeProvider>
      <PersonalThemeBridge
        workspaceId="org_1"
        initial={{ value: { mode: 'dark' }, revision: 1 }}
      />
    </ThemeProvider>
  )

  expect(JSON.parse(saved()!)).toEqual({
    mode: 'dark',
    light: '#111214',
    dark: '#111214',
  })
  // The stylesheet follows the theme class from here.
  expect(document.documentElement.style.background).toBe('')

  view.rerender(
    <ThemeProvider>
      <PersonalThemeBridge
        workspaceId="org_1"
        initial={{ value: { mode: 'system' }, revision: 0 }}
      />
    </ThemeProvider>
  )
  expect(saved()).toBeNull()
})

it('applies a personal palette and saves a quick light/dark change without overwriting browser fallback', async () => {
  localStorage.setItem('theme', 'light')
  const accent = '#a35ee2'
  const choice = {
    value: { mode: 'custom' as const, base: 'dark' as const, accent },
    revision: 4,
  }
  const light = { ...choice.value, base: 'light' }
  mocks.request.mockResolvedValueOnce({
    data: { value: light, revision: 5 },
    error: null,
  })
  const view = render(
    <ThemeProvider>
      <PersonalThemeBridge workspaceId="org_1" initial={choice} />
      <ReadTheme />
    </ThemeProvider>
  )

  expect(await screen.findByText('Mode: dark')).toBeVisible()
  expect(
    document.documentElement.style.getPropertyValue('--console-accent')
  ).toBe(accent)
  fireEvent.click(screen.getByRole('button', { name: 'Light' }))
  await waitFor(() => expect(screen.getByText('Mode: light')).toBeVisible())
  expect(mocks.request).toHaveBeenCalledWith('/api/personal-theme', {
    method: 'PATCH',
    body: JSON.stringify({ value: light, revision: 4, workspaceId: 'org_1' }),
  })
  expect(localStorage.getItem('theme')).toBe('light')
  view.rerender(
    <ThemeProvider>
      <ReadTheme />
    </ThemeProvider>
  )
  expect(
    document.documentElement.style.getPropertyValue('--console-accent')
  ).toBe('')
})

it('drops the remembered mode for a person without a saved theme', async () => {
  localStorage.setItem(
    '876:page-background',
    JSON.stringify({ mode: 'dark', light: '#111214', dark: '#111214' })
  )
  render(
    <ThemeProvider>
      <PersonalThemeBridge
        workspaceId="org_1"
        initial={{ value: { mode: 'system' }, revision: 0 }}
      />
      <ReadTheme />
    </ThemeProvider>
  )

  // The stubbed device prefers light.
  expect(await screen.findByText('Mode: light')).toBeVisible()
  expect(document.documentElement).toHaveClass('light')
  expect(localStorage.getItem('876:page-background')).toBeNull()
})

it('applies a light/dark choice while the personal theme is unavailable', () => {
  localStorage.setItem('876:page-background', '{"mode":"dark"}')
  render(
    <ThemeProvider>
      <ReadTheme />
    </ThemeProvider>
  )

  expect(screen.getByText('Mode: dark')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Light' }))
  expect(screen.getByText('Mode: light')).toBeVisible()
})
