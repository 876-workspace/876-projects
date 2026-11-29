import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * Guards the Projects shell contract (see ./projects.css): the workspace is
 * full-bleed at every width with a sticky sidebar. There is no framed shell,
 * outer backdrop, application radius, or application shadow, and page roots
 * must not re-add gutters.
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

function readTokensCss(): string {
  return readFileSync(join(here, 'tokens.css'), 'utf8')
}

function readGlobalsCss(): string {
  return readFileSync(join(here, '..', '..', 'app', 'globals.css'), 'utf8')
}

describe('Projects shell contract', () => {
  it('never frames the app in a rounded shell', () => {
    const css = readFrameCss()

    expect(css).not.toContain('@media (min-width: 64rem)')
    expect(css).not.toMatch(/\.projects-root\s*{[^}]*border-radius/s)
    expect(css).not.toMatch(/\.projects-root\s*{[^}]*box-shadow/s)
    expect(css).not.toMatch(/\.projects-root\s*{[^}]*margin/s)
  })

  it('keeps the sidebar stuck beside full-bleed content', () => {
    const desktop = desktopCss()

    expect(desktop).toMatch(/\.projects-root\s*{[^}]*display:\s*flex/s)
    expect(desktop).toMatch(/\.projects-sidebar\s*{[^}]*position:\s*sticky/s)
    expect(desktop).toMatch(/\.projects-sidebar\s*{[^}]*height:\s*100dvh/s)
    expect(desktop).toMatch(
      /\.projects-sidebar\s*{[^}]*width:\s*var\(--projects-sidebar-width\)/s
    )
    expect(readTokensCss()).toContain('--projects-sidebar-width: 212px;')
  })

  it('keeps one shell inset instead of stacked page gutters', () => {
    const desktop = desktopCss()

    expect(desktop).toMatch(
      /\.projects-main\s*{[^}]*padding:\s*var\(--projects-workspace-pad-top\) var\(--projects-workspace-pad-x\)/s
    )
    expect(readTokensCss()).toContain('--projects-workspace-pad-x: 28px;')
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

  it('lifts only interactive or selected .ds-table rows on desktop hover', () => {
    const css = readFrameCss()
    const tableSection = css.slice(
      css.indexOf('/* ── Data tables'),
      css.lastIndexOf('@media (max-width: 39.99rem)')
    )

    expect(tableSection).not.toMatch(/\.ds-table tbody tr:hover\b/)
    expect(tableSection).not.toMatch(/\.ds-table tbody tr:has\(\+ tr:hover\)/)
    expect(tableSection).toContain(
      '.ds-table tbody tr[data-record-row]:hover td'
    )
    expect(tableSection).toContain(
      '.ds-table tbody tr:has(> td:first-child a[href]):hover td'
    )
    expect(tableSection).toContain(
      '.ds-table tbody tr:has(+ tr:hover > td:first-child a[href]) td'
    )
    expect(tableSection).toContain(
      ".ds-table tbody tr[data-state='selected'] td"
    )
  })
})
