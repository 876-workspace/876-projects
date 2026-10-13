import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * Guards the Projects shell contract (see ./projects.css): the app is
 * full-bleed with no decorative outer frame. The document scrolls naturally;
 * on desktop the sidebar sticks beside it. Page roots must not re-add gutters.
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
  it('renders no outer canvas or card on desktop', () => {
    const desktop = desktopCss()

    expect(desktop).not.toContain('--projects-outer-canvas')
    expect(desktop).not.toMatch(/\.projects-main\s*{[^}]*overflow:\s*hidden/s)
    expect(desktop).not.toMatch(/\.projects-root\s*{[^}]*border-radius/s)
    expect(desktop).not.toMatch(/\.projects-root\s*{[^}]*overflow/s)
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
})
