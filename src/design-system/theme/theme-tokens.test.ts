import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * Guards the Projects-owned design tokens (see ./tokens.css + ./theme.css).
 * Mirrors the intent of packages/ui 876-tokens.test.ts: a token that
 * references an undefined custom property fails silently (the declaration
 * is dropped), so every var() must resolve somewhere.
 */

const here = dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)

const THEME_CSS = ['tokens.css', 'theme.css'] as const

/**
 * Custom properties supplied at runtime by something outside these files:
 * --projects-hatch-c is set per element via the style prop on .hatch-fill,
 * and --font-geist-sans is set on <html> by the next/font loader.
 */
const RUNTIME_SUPPLIED = new Set(['--projects-hatch-c', '--font-geist-sans'])

function readThemeCss(): string {
  return THEME_CSS.map((file) => readFileSync(join(here, file), 'utf8')).join(
    '\n'
  )
}

/** Every custom property a stylesheet set defines, e.g. `--projects-canvas`. */
function definedProperties(css: string): Set<string> {
  return new Set(
    Array.from(css.matchAll(/(--[\w-]+)\s*:/g), (match) => match[1])
  )
}

/** Every custom property referenced through `var(--x)`. */
function referencedProperties(css: string): string[] {
  return Array.from(css.matchAll(/var\(\s*(--[\w-]+)/g), (match) => match[1])
}

describe('Projects design tokens', () => {
  it('is wired into the app globals after the shared 876 styles', () => {
    const globals = readFileSync(join(here, '../../app/globals.css'), 'utf8')

    expect(globals).toContain("@import '../design-system/theme/tokens.css';")
    expect(globals).toContain("@import '../design-system/theme/theme.css';")
    expect(globals.indexOf('@/components/ui/876.css')).toBeLessThan(
      globals.indexOf('../design-system/theme/tokens.css')
    )
  })

  it('keeps every runtime token under the --projects-* namespace', () => {
    const tokens = readFileSync(join(here, 'tokens.css'), 'utf8')
    const defined = definedProperties(tokens)

    const unprefixed = Array.from(defined).filter(
      (property) => !property.startsWith('--projects-')
    )

    expect(unprefixed).toEqual([])
  })

  it('references no custom property that nothing defines', () => {
    const css = readThemeCss()
    const defined = definedProperties(css)
    const themeDefined = definedProperties(
      readFileSync(require.resolve('tailwindcss/theme.css'), 'utf8')
    )

    const undefinedRefs = Array.from(
      new Set(
        referencedProperties(css).filter(
          (property) =>
            !defined.has(property) &&
            !themeDefined.has(property) &&
            !RUNTIME_SUPPLIED.has(property)
        )
      )
    ).sort()

    expect(undefinedRefs).toEqual([])
  })

  it('uses the workspace canvas and preserves semantic accents', () => {
    const tokens = readFileSync(join(here, 'tokens.css'), 'utf8')

    expect(tokens).toContain('--projects-canvas: var(--projects-frame);')
    expect(tokens).toContain('--projects-primary: #2b2b2d;')
    expect(tokens).toContain('--projects-radius-card: 20px;')
    expect(tokens).toContain('--projects-negative: #e5338a;')
    expect(tokens).toContain('--projects-card: #f8f8f8;')
    // The app is never framed: no outer backdrop or shell radius tokens.
    expect(tokens).not.toContain('--projects-backdrop')
    expect(tokens).not.toContain('--projects-radius-shell')
    expect(tokens).toContain('--projects-frame: #f2f2f2;')
  })

  it('maps the short utilities to the namespaced vars', () => {
    const theme = readFileSync(join(here, 'theme.css'), 'utf8')

    expect(theme).toContain('--color-canvas: var(--projects-canvas);')
    expect(theme).toContain('--color-card: var(--projects-card);')
    expect(theme).toContain('--color-primary-fg: var(--projects-primary-fg);')
    expect(theme).toContain('--radius-card: var(--projects-radius-card);')
    expect(theme).toContain('--shadow-raised: var(--projects-shadow-raised);')
    expect(theme).toContain('--shadow-pop: var(--projects-shadow-pop);')
    expect(theme).toContain('--text-display: 56px;')
    expect(theme).toContain('--text-display--font-weight: 400;')
  })

  it('keeps dark working under both theme triggers until the cutover', () => {
    const tokens = readFileSync(join(here, 'tokens.css'), 'utf8')

    expect(tokens).toContain(":root[data-theme='dark']")
    expect(tokens).toContain(':root.dark')
  })

  it('holds subtle captions at 4.5:1 on card and frame surfaces', () => {
    const tokens = readFileSync(join(here, 'tokens.css'), 'utf8')
    const light = tokens.slice(0, tokens.indexOf(":root[data-theme='dark']"))

    expect(
      contrast(light, '--projects-fg-subtle', '--projects-card')
    ).toBeGreaterThanOrEqual(4.5)
    expect(
      contrast(light, '--projects-fg-subtle', '--projects-frame')
    ).toBeGreaterThanOrEqual(4.5)
    expect(
      contrast(tokens, '--projects-fg-subtle', '--projects-card')
    ).toBeGreaterThanOrEqual(4.5)
  })
})

/** WCAG contrast of two hex custom properties; last definition wins. */
function contrast(css: string, fg: string, bg: string): number {
  const value = (property: string): string => {
    const matches = Array.from(
      css.matchAll(new RegExp(`${property}:\\s*(#[0-9a-fA-F]{6})`, 'g'))
    )
    if (matches.length === 0) throw new Error(`missing ${property}`)
    return matches[matches.length - 1]![1]!
  }
  const luminance = (hex: string): number => {
    const channels = [1, 3, 5].map((at) => {
      const c = parseInt(hex.slice(at, at + 2), 16) / 255
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
    })
    return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!
  }
  const [lighter, darker] = [luminance(value(fg)), luminance(value(bg))].sort(
    (a, b) => b - a
  )
  return (lighter! + 0.05) / (darker! + 0.05)
}
