import { describe, expect, it } from 'vitest'

import { projectsParentRoute, resolveProjectsTopBar } from './projects-top-bars'

describe('resolveProjectsTopBar', () => {
  it.each([
    ['/', 'root-list'],
    ['/issues', 'root-list'],
    ['/my-work', 'root-list'],
    ['/x/customers', 'root-list'],
    ['/m/assets', 'root-list'],
    ['/dev/adaptive', 'root-page'],
    ['/settings', 'pushed-page'],
    ['/settings/appearance', 'pushed-page'],
    ['/install', 'pushed-page'],
    ['/settings/webhooks', 'pushed-list'],
    ['/issues/drafts', 'pushed-list'],
    ['/projects/p1/plans', 'record'],
    ['/issues/ENG-12', 'record'],
    ['/issues/ENG-12/activity', 'record'],
    ['/projects/p1', 'record'],
    ['/projects/p1/plans/plan-1', 'record'],
    ['/runs/executions/e1', 'record'],
    ['/settings/users/m1/access', 'record'],
    ['/issues/new', 'form'],
    ['/issues/ENG-12/edit', 'form'],
    ['/goals/g1/promote', 'form'],
    ['/projects/new/from-template', 'form'],
    ['/projects/p1/save-as-template', 'form'],
  ] as const)('%s is %s', (pathname, config) => {
    expect(resolveProjectsTopBar(pathname).config).toBe(config)
  })

  it('gives root screens no back', () => {
    expect(resolveProjectsTopBar('/issues').back).toBeNull()
  })

  it('ignores the query and a trailing slash', () => {
    expect(resolveProjectsTopBar('/issues/?view=board').config).toBe(
      'root-list'
    )
  })
})

describe('projectsParentRoute', () => {
  it.each([
    ['/settings', '/', 'Home'],
    ['/settings/webhooks', '/settings', 'Settings'],
    ['/settings/webhooks/w1/edit', '/settings/webhooks/w1', 'W1'],
    ['/issues/ENG-12', '/issues', 'Issues'],
    ['/runs/executions/e1', '/runs', 'Runs'],
    ['/runs/ai-catalog/models/m1', '/runs/ai-catalog', 'AI catalog'],
    ['/teams/t1/cycles', '/cycles', 'Cycles'],
    ['/install', '/', 'Home'],
    ['/m/assets/a1', '/m/assets', 'Assets'],
    ['/m/assets/reports', '/m/assets', 'Assets'],
    ['/projects/p1/finance/rates/r1/edit', '/projects/p1/finance', 'Finance'],
    ['/settings/users/m1', '/settings/users', 'Members'],
  ])('%s goes back to %s', (pathname, href, label) => {
    expect(projectsParentRoute(pathname)).toEqual({ href, label })
  })

  it('has no parent at the root', () => {
    expect(projectsParentRoute('/')).toBeNull()
  })
})
