import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BrandScope } from './brand-scope.js'
import { THEME_STORAGE_KEY, ThemeProvider, useTheme } from './theme.js'

function ThemeProbe() {
  const { theme } = useTheme()
  return <output data-testid="theme">{theme}</output>
}

function brandStyles() {
  return [...document.querySelectorAll('style')].filter((node) =>
    node.textContent?.includes('--org-brand-accent')
  )
}

beforeEach(() => {
  localStorage.clear()
  // React hoists precedence stylesheets into <head>, outside the tree that
  // testing-library unmounts, so earlier tests' styles would otherwise linger.
  for (const node of brandStyles()) node.remove()
})

afterEach(() => {
  document.documentElement.classList.remove('light', 'dark')
})

describe('BrandScope', () => {
  it('declares the organization accent and its foreground on :root', () => {
    render(
      <BrandScope branding={{ accentColor: '#E11D48', appearance: 'system' }} />
    )

    expect(brandStyles().map((node) => node.textContent)).toEqual([
      ':root{--org-brand-accent:#e11d48;--org-brand-accent-foreground:#ffffff}',
    ])
  })

  it('renders a hidden marker that lets the accent fill buttons', () => {
    const { container } = render(
      <BrandScope branding={{ accentColor: '#e11d48', appearance: 'system' }} />
    )
    const marker = container.querySelector('[data-brand-scope]')

    expect(marker?.getAttribute('data-brand-fill')).toBe('accent')
    expect(marker?.hasAttribute('hidden')).toBe(true)
  })

  it('keeps a green accent out of button fills', () => {
    const { container } = render(
      <BrandScope branding={{ accentColor: '#16a34a', appearance: 'system' }} />
    )

    expect(
      container
        .querySelector('[data-brand-scope]')
        ?.getAttribute('data-brand-fill')
    ).toBe('neutral')
  })

  it.each(['red', '#e11d4', '#e11d48;}body{display:none', ''])(
    'renders no stylesheet or marker for a malformed accent %j',
    (accentColor) => {
      const { container } = render(
        <BrandScope branding={{ accentColor, appearance: 'system' }} />
      )

      expect(brandStyles()).toEqual([])
      expect(container.querySelector('[data-brand-scope]')).toBeNull()
    }
  )

  it('applies the organization color mode when the member has no choice', () => {
    const { getByTestId } = render(
      <ThemeProvider>
        <BrandScope branding={{ accentColor: '#2563eb', appearance: 'dark' }} />
        <ThemeProbe />
      </ThemeProvider>
    )

    expect(getByTestId('theme').textContent).toBe('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull()
  })

  it("keeps the member's stored choice over the organization default", () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'light')

    const { getByTestId } = render(
      <ThemeProvider>
        <BrandScope branding={{ accentColor: '#2563eb', appearance: 'dark' }} />
        <ThemeProbe />
      </ThemeProvider>
    )

    expect(getByTestId('theme').textContent).toBe('light')
    expect(document.documentElement.classList.contains('light')).toBe(true)
  })

  it('returns to the platform default when the scope unmounts', () => {
    function Harness({ branded }: { branded: boolean }) {
      return (
        <ThemeProvider>
          {branded ? (
            <BrandScope
              branding={{ accentColor: '#2563eb', appearance: 'dark' }}
            />
          ) : null}
          <ThemeProbe />
        </ThemeProvider>
      )
    }
    const { getByTestId, rerender } = render(<Harness branded />)

    act(() => rerender(<Harness branded={false} />))

    expect(getByTestId('theme').textContent).toBe('system')
  })
})
