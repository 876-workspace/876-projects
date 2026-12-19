import { describe, expect, it } from 'vitest'

import { parentRoute, resolveTopBar } from './resolve-top-bar'
import { reservesTopBarRow, TOP_BAR_CONFIGS } from './top-bar-config'

/** One case per row group of the top bar survey (§2, §3). */
describe('resolveTopBar', () => {
  it.each([
    // 8: root lists
    ['/users', 'root-list', null],
    ['/orgs', 'root-list', null],
    ['/requests', 'root-list', null],
    ['/apps', 'root-list', null],
    // 7: root pages
    ['/', 'root-page', null],
    ['/statistics', 'root-page', null],
    ['/dev/adaptive', 'root-page', null],
    // 6: redirects
    ['/dashboard', 'none', null],
    ['/communications', 'none', null],
    // 58: pushed lists
    ['/billing/operations', 'pushed-list', '/billing'],
    ['/widgets', 'pushed-list', '/services'],
    ['/requests/teams', 'pushed-list', '/requests'],
    ['/requests/customers', 'pushed-list', '/requests'],
    ['/settings/users', 'pushed-list', '/settings'],
    ['/users/ada/addresses', 'record', '/users/ada'],
    // 38: pushed pages
    ['/settings', 'pushed-page', '/'],
    ['/storage', 'pushed-page', '/services'],
    ['/users/views', 'pushed-page', '/users'],
    // 122: records and their tabs
    ['/users/ada', 'record', '/users'],
    ['/orgs/acme', 'record', '/orgs'],
    ['/apps/crm', 'record', '/apps'],
    ['/apps/crm/settings', 'record', '/apps/crm'],
    ['/requests/req_1', 'record', '/requests'],
    ['/requests/all/acme/req_1', 'record', '/requests/all'],
    ['/billing/operations/op_1', 'record', '/billing/operations'],
    // 32: forms
    ['/users/new', 'form', '/users'],
    ['/requests/req_1/edit', 'form', '/requests/req_1'],
    ['/users/ada/addresses/addr_1/edit', 'form', '/users/ada/addresses'],
  ] as const)('%s is %s with back to %s', (path, config, back) => {
    const resolved = resolveTopBar(path)
    expect(resolved.config).toBe(config)
    expect(resolved.back?.href ?? null).toBe(back)
  })

  it('treats a static sibling of a record id as a list, not a record', () => {
    expect(resolveTopBar('/requests/teams').config).toBe('pushed-list')
    expect(resolveTopBar('/requests/forms').config).toBe('pushed-list')
  })

  it('ignores the query and the hash', () => {
    expect(resolveTopBar('/users?view=active#top').config).toBe('root-list')
  })
})

describe('parentRoute', () => {
  it('names the parent', () => {
    expect(parentRoute('/orgs/acme')).toEqual({
      href: '/orgs',
      label: 'Organizations',
    })
    expect(parentRoute('/apps/crm/plans')).toEqual({
      href: '/apps/crm',
      label: 'Crm',
    })
    expect(parentRoute('/widgets')).toEqual({
      href: '/services',
      label: 'Services',
    })
  })

  it('skips ancestors that render no UI', () => {
    expect(parentRoute('/workspace/acme/crm')?.href).toBe('/')
    expect(parentRoute('/communications/email')?.href).toBe('/')
  })

  it('has no parent at the root', () => {
    expect(parentRoute('/')).toBeNull()
  })
})

describe('reservesTopBarRow', () => {
  it('reserves the row only when the bar shows something before scroll', () => {
    expect(reservesTopBarRow(TOP_BAR_CONFIGS['root-page'])).toBe(false)
    expect(reservesTopBarRow(TOP_BAR_CONFIGS['root-list'])).toBe(true)
    expect(reservesTopBarRow(TOP_BAR_CONFIGS['pushed-page'])).toBe(true)
    expect(reservesTopBarRow(TOP_BAR_CONFIGS.none)).toBe(false)
  })
})
