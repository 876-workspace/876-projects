import { describe, expect, it } from 'vitest'

import { buildProjectTabs } from './project-tabs'

describe('buildProjectTabs', () => {
  it('lists the project sections with an exact overview tab', () => {
    const tabs = buildProjectTabs('p1', [])

    expect(tabs.map((tab) => tab.label)).toEqual([
      'Overview',
      'Activity',
      'Plans',
      'Docs',
      'Software',
      'Discussions',
      'Clients',
      'Gantt',
      'Time',
      'Finance',
    ])
    expect(tabs[0]).toMatchObject({ href: '/projects/p1', exact: true })
  })

  it('appends custom-module record lists with encoded keys', () => {
    const tabs = buildProjectTabs('p1', [
      { key: 'risk register', pluralName: 'Risks' },
    ])

    expect(tabs.at(-1)).toEqual({
      label: 'Risks',
      href: '/projects/p1/m/risk%20register',
    })
  })
})
