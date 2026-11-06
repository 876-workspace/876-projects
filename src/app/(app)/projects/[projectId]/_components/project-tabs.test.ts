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
        'Docs',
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
})
