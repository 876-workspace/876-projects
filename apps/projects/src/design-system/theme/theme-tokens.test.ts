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
    expect(globals.indexOf('@876/ui/876.css')).toBeLessThan(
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
    expect(tokens).toContain('--projects-primary: #151514;')
    expect(tokens).toContain('--projects-radius-card: 22px;')
    expect(tokens).toContain('--projects-negative: #e5338a;')
    expect(tokens).not.toContain('--projects-outer-canvas')
    expect(tokens).not.toContain('--projects-radius-shell')
    expect(tokens).toContain('--projects-frame: #f5f5f3;')
  })

  it('maps the short utilities to the namespaced vars', () => {
    const theme = readFileSync(join(here, 'theme.css'), 'utf8')

    expect(theme).toContain('--color-canvas: var(--projects-canvas);')
    expect(theme).toContain('--color-primary-fg: var(--projects-primary-fg);')
    expect(theme).toContain('--radius-card: var(--projects-radius-card);')
    expect(theme).toContain('--shadow-pop: var(--projects-shadow-pop);')
    expect(theme).toContain('--text-display: 56px;')
    expect(theme).toContain('--text-display--font-weight: 500;')
  })

  it('keeps dark working under both theme triggers until the cutover', () => {
    const tokens = readFileSync(join(here, 'tokens.css'), 'utf8')

    expect(tokens).toContain(":root[data-theme='dark']")
    expect(tokens).toContain(':root.dark')
  })
})
