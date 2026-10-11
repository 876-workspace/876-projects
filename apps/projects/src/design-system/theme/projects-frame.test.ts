import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * Guards the Projects shell contract (see ./projects.css): the app is
 * full-bleed at every width — no gray outer canvas, no rounded card, no
 * capped frame. The document scrolls naturally; on desktop the sidebar
 * sticks beside it. Page roots must not re-add desktop gutters.
 */

const here = dirname(fileURLToPath(import.meta.url))

function readFrameCss(): string {
  return readFileSync(join(here, 'projects.css'), 'utf8')
}

function desktopCss(): string {
  const css = readFrameCss()
  return css.slice(css.indexOf('@media (min-width: 40rem)'))
}

describe('Projects shell contract', () => {
  it('renders no outer canvas or card on desktop', () => {
    const desktop = desktopCss()

    expect(desktop).not.toContain('--projects-outer-canvas')
    expect(desktop).not.toContain('overflow: hidden')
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
  })

  it('gives migrated pages gutters only on phones', () => {
    const css = readFrameCss()
    const mobile = css.slice(0, css.indexOf('@media (min-width: 40rem)'))

    expect(mobile).toMatch(/\.projects-page\s*{[^}]*padding:\s*16px 16px 0/s)
  })
})
