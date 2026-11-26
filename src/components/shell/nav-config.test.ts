import {
  can,
  resolveNavigation,
  type AccessContext,
} from '@876/projects/shared/core/access/index'
import { PROJECTS_PERMISSION_CATALOG } from '@876/projects/product'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { PROJECTS_NAVIGATION as navConfig } from '@876/projects/product'
import { NAV_ICONS } from './nav-icons.js'
import { MobileNav } from './mobile-nav.js'

vi.mock('next/navigation', () => ({
  usePathname: () => '/issues',
}))

/**
 * End-state commercial entitlement: all fourteen canonical modules. Navigation
 * entries gate on their target module, so resolution tests build contexts
 * from this set and remove entries to prove gating (unit scope only — the
 * service-side commercial materialization itself lands separately).
 */
const ENTITLED_MODULES = [
  'projects',
  'issues',
  'goals',
  'cycles',
  'calendar',
  'time-tracking',
  'reports',
  'delivery',
  'automation',
  'integrations',
  'documentation',
  'project-finance',
  'client-portal',
  'custom-data',
]

function context(
  permissions: string[],
  features: string[] = [],
  modules: string[] = ENTITLED_MODULES
): AccessContext {
  return {
    subject: { userId: 'user_1' },
    modules,
    permissions,
    features,
    experiments: {},
  }
}

function routeSource(href: string): string {
  const segment = href === '/' ? '' : href
  const candidates = [
    `src/app/(app)${segment}/page.tsx`,
    `src/app/(app)${segment}/layout.tsx`,
    `src/app/(app)${segment}/(list)/page.tsx`,
  ]

  for (const candidate of candidates) {
    const file = join(process.cwd(), candidate)
    if (existsSync(file)) return readFileSync(file, 'utf8')
  }

  throw new Error(`No guarded route source found for ${href}`)
}

/**
 * Reads the permission each destination route actually guards on, so the
 * binding assertion compares the registry against source rather than a second
 * hand-maintained permission map.
 */
function guardedPermissionOf(href: string): string {
  const source = routeSource(href)
  const direct = source.match(/requireAppPermission\(\s*'([^']+)'/)
  if (direct) return direct[1]

  const moduleAware = source.match(
    /requireAppAccess\(\s*\{[\s\S]*?permission:\s*'([^']+)'[\s\S]*?\}\s*\)/
  )
  if (moduleAware) return moduleAware[1]

  throw new Error(`No app permission guard found for ${href}`)
}

/**
 * Reads the composed permission set a destination route actually guards on,
 * so the binding assertion compares the registry against source.
 */
function guardedAnyPermissionsOf(href: string): readonly string[] {
  const source = routeSource(href)
  const composed = source.match(/anyPermission:\s*\[([\s\S]*?)\]/)
  if (!composed) throw new Error(`No anyPermission guard found for ${href}`)
  return [...composed[1]!.matchAll(/'([^']+)'/g)].map((match) => match[1]!)
}

function guardedModuleOf(href: string): string | null {
  const source = routeSource(href)
  const moduleAware = source.match(
    /requireAppAccess\(\s*\{[\s\S]*?module:\s*'([^']+)'[\s\S]*?\}\s*\)/
  )
  return moduleAware?.[1] ?? null
}

describe('Projects navigation access binding', () => {
  it('shows the exact permission-rich href set when commercial modules are entitled', () => {
    expect(
      resolveNavigation(
        navConfig,
        context(PROJECTS_PERMISSION_CATALOG.permissions.map(({ key }) => key))
      ).flatMap((group) => group.entries.map(({ href }) => href))
    ).toEqual([
      '/',
      '/my-work',
      '/review',
      '/time',
      '/projects',
      '/docs',
      '/initiatives',
      '/goals',
      '/cycles',
      '/calendar',
      '/runs',
      '/issues',
      '/board',
      '/inbox',
      '/reports',
      '/labels',
      '/settings/users',
      '/settings',
    ])
  })

  it('shows Runs and composed My Work with delivery entitlement and view permission', () => {
    const hrefs = (access: AccessContext) =>
      resolveNavigation(navConfig, access).flatMap((group) =>
        group.entries.map(({ href }) => href)
      )

    expect(hrefs(context(['delivery.view'], [], ['delivery']))).toEqual([
      '/my-work',
      '/runs',
    ])
    expect(
      hrefs(context(['delivery.view'], [], ['projects', 'issues']))
    ).not.toContain('/runs')
    expect(hrefs(context(['projects.view'], [], ['delivery']))).not.toContain(
      '/runs'
    )
  })

  it('shows only the dashboard to a dashboard-only member', () => {
    expect(
      resolveNavigation(navConfig, context(['dashboard.view'])).flatMap(
        (group) => group.entries.map(({ href }) => href)
      )
    ).toEqual(['/'])
  })

  it('removes entries whose permission is absent', () => {
    expect(
      resolveNavigation(navConfig, context(['dashboard.view'])).flatMap(
        (group) => group.entries.map(({ href }) => href)
      )
    ).not.toContain('/projects')
  })

  it('removes single-module entries without entitlement but composes My Work from accessible sources', () => {
    const hrefs = resolveNavigation(
      navConfig,
      context(['projects.view', 'issues.view'], [], ['issues'])
    ).flatMap((group) => group.entries.map(({ href }) => href))

    expect(hrefs).not.toContain('/projects')
    expect(hrefs).not.toContain('/goals')
    expect(hrefs).not.toContain('/cycles')
    expect(hrefs).not.toContain('/calendar')
    expect(hrefs).toContain('/my-work')
    expect(hrefs).toContain('/issues')

    const withoutSources = resolveNavigation(
      navConfig,
      context(['dashboard.view'], [], ['issues'])
    ).flatMap((group) => group.entries.map(({ href }) => href))
    expect(withoutSources).not.toContain('/my-work')
  })

  it('groups entries into Work, Plan, Track and Insights', () => {
    expect(navConfig.map((group) => group.key)).toEqual([
      'work',
      'plan',
      'track',
      'insights',
      'configuration',
      'settings',
    ])

    const group = (key: string) =>
      navConfig
        .find((candidate) => candidate.key === key)!
        .entries.map(({ href }) => href)

    expect(group('work')).toEqual(['/', '/my-work', '/review', '/time'])
    expect(group('plan')).toEqual([
      '/projects',
      '/docs',
      '/initiatives',
      '/goals',
      '/cycles',
      '/calendar',
    ])
    expect(group('track')).toEqual([
      '/agents',
      '/fleet',
      '/runs',
      '/issues',
      '/board',
      '/inbox',
    ])
  })

  it('shows Docs after Projects only with the documentation module', () => {
    const hrefs = (modules: string[]) =>
      resolveNavigation(
        navConfig,
        context(['projects.view'], [], modules)
      ).flatMap((group) => group.entries.map(({ href }) => href))

    const withDocs = hrefs(['projects', 'documentation'])
    expect(withDocs.indexOf('/docs')).toBe(withDocs.indexOf('/projects') + 1)
    expect(hrefs(['projects'])).not.toContain('/docs')
    expect(hrefs(['documentation'])).toContain('/docs')
    const entry = navConfig
      .flatMap((group) => group.entries)
      .find(({ href }) => href === '/docs')
    expect(entry?.requires).toEqual({
      module: 'documentation',
      permission: 'projects.view',
    })
  })

  it('gates Calendar on its module and composes My Work from source permissions', () => {
    const entries = navConfig
      .flatMap((group) => group.entries)
      .filter(({ href }) => href === '/calendar' || href === '/my-work')

    expect(entries.map(({ title }) => title)).toEqual(['My Work', 'Calendar'])
    expect(entries[0]!.requires).toEqual({
      anyPermission: ['projects.view', 'issues.view', 'delivery.view'],
    })
    expect(entries[1]!.requires).toEqual({
      module: 'calendar',
      permission: 'projects.view',
    })
  })

  it('resolves every navigation icon key to an icon the rail can draw', () => {
    for (const entry of navConfig.flatMap((group) => group.entries))
      expect(Object.keys(NAV_ICONS)).toContain(entry.icon)
  })

  it('removes Issues, Board, Inbox, and Labels when the issues module is not entitled', () => {
    const hrefs = resolveNavigation(
      navConfig,
      context(
        ['projects.view', 'issues.view', 'labels.view'],
        [],
        ENTITLED_MODULES.filter((module) => module !== 'issues')
      )
    ).flatMap((group) => group.entries.map(({ href }) => href))

    expect(hrefs).toContain('/projects')
    expect(hrefs).toContain('/goals')
    expect(hrefs).toContain('/cycles')
    expect(hrefs).not.toContain('/issues')
    expect(hrefs).not.toContain('/board')
    expect(hrefs).not.toContain('/inbox')
    expect(hrefs).not.toContain('/labels')
  })

  it('returns structurally cloneable server output without mutating the registry', () => {
    const before = structuredClone(navConfig)
    const resolved = resolveNavigation(navConfig, context(['dashboard.view']))
    expect(structuredClone(resolved)).toEqual(resolved)
    expect(navConfig).toEqual(before)
  })

  it('binds every navigation permission to the destination route guard', () => {
    for (const entry of navConfig.flatMap((group) => group.entries)) {
      if (entry.requires?.anyPermission) {
        expect(guardedAnyPermissionsOf(entry.href)).toEqual(
          entry.requires.anyPermission
        )
        continue
      }
      expect(entry.requires?.permission).toBe(guardedPermissionOf(entry.href))
    }
  })

  it('binds every module-gated navigation entry to the destination route module guard', () => {
    for (const entry of navConfig.flatMap((group) => group.entries)) {
      if (!entry.requires?.module) continue
      expect(guardedModuleOf(entry.href)).toBe(entry.requires.module)
    }
  })

  it('requires only permissions granted by a seeded role template', () => {
    const superAdminPermissions = PROJECTS_PERMISSION_CATALOG.permissions.map(
      ({ key }) => key
    )
    for (const entry of navConfig.flatMap((group) => group.entries)) {
      const permissions = entry.requires?.anyPermission ?? [
        entry.requires?.permission,
      ]
      for (const permission of permissions)
        expect(superAdminPermissions).toContain(permission)
    }
  })

  it('does not treat a feature as a permission', () => {
    expect(can(context([], ['projects-search-bar']), 'dashboard.view')).toBe(
      false
    )
  })

  it('lists every navigation entry by label in the mobile navigation sheet', async () => {
    const navigation = resolveNavigation(
      navConfig,
      context(PROJECTS_PERMISSION_CATALOG.permissions.map(({ key }) => key))
    )

    render(
      createElement(MobileNav, {
        apps: [],
        currentOrg: { id: 'org_1', name: 'Acme', slug: 'acme' },
        navigation,
        orgs: [],
        createActions: [],
        uiFeatures: {
          searchBar: false,
          themeSwitcher: false,
          globalAdd: false,
          appSwitcher: false,
          orgSwitcher: false,
        },
      })
    )

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }))

    const navigationSheet = await screen.findByRole('navigation', {
      name: 'Projects navigation',
    })
    for (const entry of navigation.flatMap((group) => group.entries))
      expect(
        screen.getByRole('link', { name: entry.title })
      ).toBeInTheDocument()

    expect(navigationSheet).toBeInTheDocument()
  })
})
