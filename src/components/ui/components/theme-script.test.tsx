// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  PAGE_BACKGROUND_DARK,
  PAGE_BACKGROUND_LIGHT,
  PAGE_BACKGROUND_STORAGE_KEY,
  savePageBackground,
} from '../lib/page-background.js'
import { ThemeScript } from './theme-script.js'
import { ThemeProvider } from './theme.js'

/** Runs the script as the browser would, on a system with this preference. */
function paint(system: 'light' | 'dark') {
  vi.spyOn(window, 'matchMedia').mockReturnValue({
    matches: system === 'dark',
    addEventListener: () => {},
    removeEventListener: () => {},
  } as unknown as MediaQueryList)
  new Function(ThemeScript({}).props.dangerouslySetInnerHTML.__html)()
  return document.documentElement
}

const save = (value: unknown) =>
  localStorage.setItem(PAGE_BACKGROUND_STORAGE_KEY, JSON.stringify(value))

const themeColors = () =>
  [...document.querySelectorAll('meta[name="theme-color"]')].map((tag) =>
    tag.getAttribute('content')
  )

/** The two tags the viewport renders, one for each system preference. */
function addViewportTags() {
  for (const color of [PAGE_BACKGROUND_LIGHT, PAGE_BACKGROUND_DARK]) {
    const tag = document.createElement('meta')
    tag.name = 'theme-color'
    tag.content = color
    document.head.append(tag)
  }
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
  document.head.innerHTML = ''
  document.documentElement.removeAttribute('class')
  document.documentElement.removeAttribute('style')
})

describe('the page background', () => {
  it('is the one the stylesheet uses', () => {
    const tokens = readFileSync(
      resolve(process.cwd(), 'src/design-system/theme/tokens.css'),
      'utf8'
    )
    expect(
      [...tokens.matchAll(/--console-frame:\s*(#[0-9a-f]{6});/g)].map(
        (match) => match[1]
      )
    ).toEqual([PAGE_BACKGROUND_LIGHT, PAGE_BACKGROUND_DARK])
  })
})

describe('ThemeScript', () => {
  it('applies a saved background for the theme in use', () => {
    save({ light: '#101010', dark: '#202020' })
    localStorage.setItem('theme', 'dark')

    expect(paint('light').style.background).toBe('rgb(32, 32, 32)')
  })

  it.each([
    ['a CSS expression', { light: 'url(x)', dark: '#111214' }],
    ['a short colour', { light: '#eee', dark: '#111214' }],
    ['one colour', { light: '#eef0f2' }],
    ['text that is not JSON', undefined],
  ])('ignores %s and still applies the theme', (_, value) => {
    if (value) save(value)
    else localStorage.setItem(PAGE_BACKGROUND_STORAGE_KEY, '{')

    const root = paint('dark')

    expect(root.style.background).toBe('')
    expect(root).toHaveClass('dark')
  })

  it('leaves theme-color alone when the system gives the same background', () => {
    addViewportTags()
    localStorage.setItem('theme', 'dark')

    paint('dark')

    expect(themeColors()).toEqual([PAGE_BACKGROUND_LIGHT, PAGE_BACKGROUND_DARK])
  })

  it('sets theme-color when the saved choice differs from the system', () => {
    addViewportTags()
    localStorage.setItem('theme', 'dark')

    paint('light')

    expect(themeColors()).toEqual([PAGE_BACKGROUND_DARK, PAGE_BACKGROUND_DARK])
  })

  it('adds a theme-color tag when none is parsed yet', () => {
    save({ light: PAGE_BACKGROUND_DARK, dark: PAGE_BACKGROUND_DARK })

    paint('light')

    expect(themeColors()).toEqual([PAGE_BACKGROUND_DARK])
  })
})

describe('the saved mode', () => {
  it.each([
    ['dark', 'light', 'dark'],
    ['light', 'dark', 'light'],
    // `system` is a saved choice too: it beats the logged-out one.
    ['system', 'dark', 'dark'],
  ] as const)(
    'saved as %s on a %s device paints %s, before and after ThemeProvider mounts',
    (mode, system, painted) => {
      localStorage.setItem('theme', painted === 'dark' ? 'light' : 'dark')
      savePageBackground(mode)

      expect(paint(system)).toHaveClass(painted)
      render(<ThemeProvider>page</ThemeProvider>)
      expect(document.documentElement).toHaveClass(painted)
    }
  )

  it.each([
    ['nothing saved', null],
    ['an unknown mode', '{"mode":"sepia"}'],
    ['text that is not JSON', '{'],
    ['a JSON null', 'null'],
  ])('follows the device with %s', (_, stored) => {
    if (stored) localStorage.setItem(PAGE_BACKGROUND_STORAGE_KEY, stored)

    expect(paint('dark')).toHaveClass('dark')
    render(<ThemeProvider>page</ThemeProvider>)
    expect(document.documentElement).toHaveClass('dark')
  })
})
