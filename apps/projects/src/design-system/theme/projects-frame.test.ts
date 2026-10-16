import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * Guards the Projects shell contract (see ./projects.css): below 1024px the
 * canvas goes full-bleed with a sticky sidebar; at 1024px and up the app
 * lives inside a rounded shell on the backdrop with its own scroll region.
 * Page roots must not re-add gutters.
 */

const here = dirname(fileURLToPath(import.meta.url))

function readFrameCss(): string {
  return readFileSync(join(here, 'projects.css'), 'utf8')
}

function desktopCss(): string {
  const css = readFrameCss()
  return css.slice(css.indexOf('@media (min-width: 40rem)'))
}

function mobileCss(): string {
  const css = readFrameCss()
  return css.slice(0, css.indexOf('@media (min-width: 40rem)'))
}

function readGlobalsCss(): string {
  return readFileSync(join(here, '..', '..', 'app', 'globals.css'), 'utf8')
}

describe('Projects shell contract', () => {
  it('frames the app in a rounded shell on wide desktop', () => {
    const css = readFrameCss()
    const shell = css.slice(css.indexOf('@media (min-width: 64rem)'))

    expect(shell).toMatch(
      /\.projects-root\s*{[^}]*border-radius:\s*var\(--projects-radius-shell\)/s
    )
    expect(shell).toMatch(/\.projects-root\s*{[^}]*overflow:\s*hidden/s)
    expect(shell).toMatch(
      /\.projects-root\s*{[^}]*box-shadow:\s*var\(--projects-shadow-shell\)/s
    )
    expect(shell).toMatch(/\.projects-main\s*{[^}]*overflow-y:\s*auto/s)
  })

  it('keeps the sidebar stuck beside full-bleed content', () => {
    const desktop = desktopCss()

    expect(desktop).toMatch(/\.projects-root\s*{[^}]*display:\s*flex/s)
    expect(desktop).toMatch(/\.projects-sidebar\s*{[^}]*position:\s*sticky/s)
    expect(desktop).toMatch(/\.projects-sidebar\s*{[^}]*height:\s*100dvh/s)
    expect(desktop).toMatch(/\.projects-sidebar\s*{[^}]*width:\s*176px/s)
  })

  it('keeps one shell inset instead of stacked page gutters', () => {
    const desktop = desktopCss()

    expect(desktop).toMatch(
      /\.projects-main\s*{[^}]*padding:\s*20px 24px 32px/s
    )
    expect(desktop).toMatch(/\.projects-page\s*{[^}]*padding:\s*0/s)
    expect(desktop).not.toContain('--projects-mobile-safe-top')
  })

  it('gives migrated pages gutters only on phones', () => {
    const mobile = mobileCss()

    expect(mobile).toMatch(/\.projects-page\s*{[^}]*padding:\s*16px 16px 0/s)
  })

  it('respects the iOS standalone top safe area on phones', () => {
    const mobile = mobileCss()

    expect(mobile).toMatch(
      /\.projects-main\s*{[^}]*padding-top:\s*var\(--projects-mobile-safe-top\)/s
    )
  })

  it('reserves one shared bottom clearance for the floating overlays', () => {
    const mobile = mobileCss()

    expect(mobile).toMatch(
      /\.projects-main\s*{[^}]*padding-bottom:\s*var\(--projects-mobile-content-bottom-clearance\)/s
    )
  })

  it('defines the mobile shell geometry tokens centrally', () => {
    const globals = readGlobalsCss()

    expect(globals).toContain(
      '--projects-mobile-safe-top: env(safe-area-inset-top, 0px)'
    )
    expect(globals).toContain('--projects-mobile-tabbar-bottom: calc(')
    expect(globals).toContain('--projects-mobile-fab-bottom: calc(')
    expect(globals).toContain(
      '--projects-mobile-content-bottom-clearance: calc('
    )
  })

  it('rings every keyboard-reachable control in info at 2px offset', () => {
    const css = readFrameCss()

    expect(css).toMatch(
      /:where\(\s*a,\s*button,\s*input,\s*select,\s*textarea/s
    )
    expect(css).toMatch(
      /\):focus-visible\s*{\s*outline:\s*2px solid var\(--projects-info\);\s*outline-offset:\s*2px;/s
    )
  })

  it('collapses motion under reduced-motion', () => {
    const css = readFrameCss()
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion'))

    expect(reduced).toContain('animation-duration: 0.01ms !important')
    expect(reduced).toContain('transition-duration: 0.01ms !important')
  })
})
