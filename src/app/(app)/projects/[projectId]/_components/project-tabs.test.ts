import { describe, expect, it } from 'vitest'

import { buildProjectTabs } from './project-tabs.js'

describe('buildProjectTabs', () => {
  it('lists the project sections with an exact overview tab', () => {
    const tabs = buildProjectTabs('p1', [])

    expect(tabs.filter((tab) => !tab.overflow).map((tab) => tab.label)).toEqual(
      ['Overview', 'Work', 'Plan', 'Docs']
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

  it('leaves out Context, Runs and Verification until slice P4 adds them', () => {
    const labels = buildProjectTabs('p1', []).map((tab) => tab.label)
    for (const label of ['Context', 'Runs', 'Verification'])
      expect(labels).not.toContain(label)
  })
})
