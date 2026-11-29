import { describe, expect, it } from 'vitest'

import { buildProjectTabs } from './project-tabs.js'

describe('buildProjectTabs', () => {
  it('lists the project sections with an exact overview tab', () => {
    const tabs = buildProjectTabs('p1', [])

    expect(tabs.filter((tab) => !tab.overflow).map((tab) => tab.label)).toEqual(
      [
        'Overview',
        'Work',
        'Plan',
        'Context',
        'Runs',
        'Decisions',
        'Verification',
        'Software',
        'Docs',
        'Glossary',
      ]
    )
    expect(tabs.filter((tab) => tab.overflow).map((tab) => tab.label)).toEqual([
      'Updates',
      'Releases',
      'Posts',
      'Activity',
      'Gantt',
      'Time',
      'Clients',
      'Finance',
      'Code',
      'Settings',
    ])
    expect(tabs[0]).toMatchObject({ href: '/projects/p1', exact: true })
  })

  it('appends custom-module record lists with encoded keys', () => {
    const tabs = buildProjectTabs('p1', [
      { key: 'risk register', pluralName: 'Risks' },
    ])

    expect(tabs.find((tab) => tab.label === 'Risks')).toEqual({
      label: 'Risks',
      href: '/projects/p1/m/risk%20register',
      overflow: true,
    })
  })

  it('links Context, Runs and Verification to their P4 routes', () => {
    const tabs = buildProjectTabs('p1', [])
    expect(tabs.find((tab) => tab.label === 'Context')).toEqual({
      label: 'Context',
      href: '/projects/p1/context',
    })
    expect(tabs.find((tab) => tab.label === 'Runs')).toEqual({
      label: 'Runs',
      href: '/projects/p1/runs',
    })
    expect(tabs.find((tab) => tab.label === 'Verification')).toEqual({
      label: 'Verification',
      href: '/projects/p1/verification',
    })
  })

  it('hides Runs and Verification when the delivery module is off', () => {
    const labels = buildProjectTabs('p1', [], { delivery: false }).map(
      (tab) => tab.label
    )
    expect(labels).not.toContain('Runs')
    expect(labels).not.toContain('Verification')
    expect(labels).toContain('Docs')
  })

  it('shows one Client Portal tab when contact management is available', () => {
    const path = '/projects/p%201/x/client-portal'
    const portalTab = { label: 'Client Portal', href: path, overflow: true }
    expect(buildProjectTabs('p 1', [], { contactPortal: false })).not.toContainEqual(portalTab)
    expect(buildProjectTabs('p 1', [], { contactPortal: true })).toContainEqual(portalTab)
    const tabs = buildProjectTabs('p 1', [], { contactPortal: true, extensions: [portalTab] })
    expect(tabs.filter(({ href }) => href === path)).toEqual([portalTab])
  })

  it('drops built-in Time and Finance tabs when hosted project pages supersede them', () => {
    const load = async () => ({ default: () => null })
    const hostedPages = [
      {
        module: 'time-tracking',
        scope: 'project' as const,
        title: 'Time',
        load,
        redirects: [{ from: '/projects/:id/time' }],
      },
      {
        module: 'project-finance',
        scope: 'project' as const,
        title: 'Finance',
        load,
        redirects: [{ from: '/projects/:id/finance' }],
      },
    ]
    const hostedProjectTabs = [
      { module: 'time-tracking', label: 'Time', overflow: false },
      { module: 'project-finance', label: 'Finance', overflow: true },
    ]
    const extensions = [
      { label: 'Time', href: '/projects/p1/x/time-tracking', overflow: false },
      { label: 'Finance', href: '/projects/p1/x/project-finance', overflow: true },
    ]

    const tabs = buildProjectTabs('p1', [], {
      extensions,
      hostedPages,
      hostedProjectTabs,
    })

    expect(tabs.filter((tab) => tab.label === 'Time')).toEqual([
      { label: 'Time', href: '/projects/p1/x/time-tracking', overflow: false },
    ])
    expect(tabs.filter((tab) => tab.label === 'Finance')).toEqual([
      { label: 'Finance', href: '/projects/p1/x/project-finance', overflow: true },
    ])
  })

  it('does not fall back to legacy Time tab when hosted Time tab is hidden by access control', () => {
    const load = async () => ({ default: () => null })
    const tabs = buildProjectTabs('p1', [], {
      extensions: [],
      hostedPages: [
        {
          module: 'time-tracking',
          scope: 'project',
          title: 'Time',
          load,
          redirects: [{ from: '/projects/:id/time' }],
        },
      ],
      hostedProjectTabs: [{ module: 'time-tracking', label: 'Time' }],
    })

    expect(tabs.filter((tab) => tab.label === 'Time')).toEqual([])
  })
})
