import { isValidElement } from 'react'
import { describe, expect, it } from 'vitest'

import {
  createGoalAction,
  createIssueAction,
  OPEN_SEARCH_COMMAND,
  openSearchAction,
} from './projects-common-actions'

describe('Projects common page actions', () => {
  it('builds New issue as the primary link to the create page', () => {
    expect(createIssueAction('issues')).toMatchObject({
      id: 'issues.create-issue',
      kind: 'link',
      href: '/issues/new',
      label: 'New issue',
      placement: 'primary',
    })
  })

  it('lets a page prefill the create link and disable it with a reason', () => {
    expect(
      createIssueAction('team', {
        href: '/issues/new?team=core',
        disabled: true,
        disabledReason: 'Needs permission to create issues',
      })
    ).toMatchObject({
      href: '/issues/new?team=core',
      disabled: true,
      disabledReason: 'Needs permission to create issues',
    })
  })

  it('builds New goal as the primary link to the create page', () => {
    expect(createGoalAction('goals')).toMatchObject({
      id: 'goals.create-goal',
      kind: 'link',
      href: '/goals/new',
      label: 'New goal',
      placement: 'primary',
    })
  })

  it('builds Search as a secondary command the shell handles', () => {
    expect(openSearchAction('home')).toMatchObject({
      id: 'home.search',
      kind: 'command',
      command: OPEN_SEARCH_COMMAND,
      placement: 'secondary',
    })
  })

  it.each([
    ['issue', createIssueAction('a')],
    ['goal', createGoalAction('b')],
    ['search', openSearchAction('c')],
  ])(
    'keeps the %s action serializable with a renderable icon',
    (_n, action) => {
      const { icon, ...data } = action
      expect(isValidElement(icon)).toBe(true)
      expect(JSON.parse(JSON.stringify(data))).toStrictEqual(data)
    }
  )
})
