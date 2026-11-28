import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PROJECTS_NAVIGATION } from '@876/projects/product'
import { describe, expect, it } from 'vitest'

import { SETTINGS_GROUPS } from '@/app/(app)/settings/_lib/settings-nav'

import { destinationFor, hasDestination } from './destinations.js'
import { NAV_ICONS } from './nav-icons.js'

const here = dirname(fileURLToPath(import.meta.url))

describe('Projects destinations registry', () => {
  it('assigns an explicit destination tone and icon to every root nav entry', () => {
    for (const entry of PROJECTS_NAVIGATION.flatMap((group) => group.entries)) {
      expect(
        hasDestination(entry.key),
        `Missing destination entry for nav key "${entry.key}"`
      ).toBe(true)
      const destination = destinationFor(entry.key, entry.icon)
      expect(Object.keys(NAV_ICONS)).toContain(destination.icon)
    }
  })

  it('assigns an explicit destination tone and icon to every settings nav icon key', () => {
    for (const item of SETTINGS_GROUPS.flatMap((group) => group.items)) {
      expect(
        hasDestination(item.icon),
        `Missing destination entry for settings icon "${item.icon}"`
      ).toBe(true)
      const destination = destinationFor(item.icon, item.icon)
      expect(Object.keys(NAV_ICONS)).toContain(destination.icon)
    }
  })

  it('falls back to slate and preserves the fallback icon for unknown keys', () => {
    expect(destinationFor('custom-module-risks', 'forms')).toEqual({
      icon: 'forms',
      tone: 'slate',
    })
  })
})

describe('phone.css contract', () => {
  const css = readFileSync(join(here, 'phone.css'), 'utf8')
  const tokensCss = readFileSync(
    join(here, '../../design-system/theme/tokens.css'),
    'utf8'
  )

  it('applies the iOS system font stack and bold 30px titles on phone viewports', () => {
    const desktopMediaIndex = tokensCss.indexOf('@media (min-width: 40rem)')
    expect(desktopMediaIndex).toBeGreaterThan(-1)
    expect(tokensCss.slice(0, desktopMediaIndex)).toContain(
      "-apple-system, BlinkMacSystemFont, 'SF Pro Text'"
    )
    expect(tokensCss.slice(desktopMediaIndex)).toMatch(
      /--projects-font-sans:\s*var\(--font-geist-sans,\s*'Geist'\)/
    )
    expect(css).toContain('font-size: 30px;')
    expect(css).toContain('font-weight: 700;')
  })

  it('starts phone pages under the safe-area status bar and reserves top bar clearance for back buttons', () => {
    expect(css).toContain('env(safe-area-inset-top, 0px)')
    expect(css).toContain('--projects-phone-bar-clearance')
    expect(css).toContain("[data-slot='context-back']")
    expect(css).toContain("[data-slot='page-back']")
  })

  it('defines dock, separate search button, collapsing title bar, grouped list, and account sheet header recipes', () => {
    expect(css).toContain('.projects-dock-bar')
    expect(css).toContain('.projects-dock-search')
    expect(css).toContain('.projects-phone-back')
    expect(css).toContain('.projects-phone-titlebar')
    expect(css).toContain('.projects-grouped')
    expect(css).toContain('.projects-destination-icon')
    expect(css).toContain('.projects-account-header')
  })

  it('reads Phase 1 apps-theme tokens with no hard-coded hex fallbacks', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(css).toContain('var(--projects-on-tone)')
    expect(css).toContain('var(--projects-accent)')
    expect(css).toContain('var(--projects-accent-fg)')
    expect(css).toContain('var(--projects-shadow-dock)')
    for (const tone of [
      'blue',
      'violet',
      'pink',
      'green',
      'amber',
      'teal',
      'slate',
    ]) {
      expect(css).toContain(`var(--projects-${tone})`)
    }
  })
})
