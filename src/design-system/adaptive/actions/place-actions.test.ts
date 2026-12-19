import { createElement as createActionIcon, isValidElement } from 'react'
import {
  AdjustmentsHorizontalIcon as ConsoleActionAdjustmentsHorizontalIcon,
  ArrowDownFromLine as ConsoleActionArrowDownFromLine,
  Plus as ConsoleActionPlus,
  Trash as ConsoleActionTrash,
} from '@/components/ui/icons'

import { describe, expect, it } from 'vitest'

import {
  createGoalAction,
  createIssueAction,
  openSearchAction,
} from './projects-common-actions'

import { groupActions, placeActions } from './place-actions'
import type { PageAction } from './types'

const add: PageAction = {
  id: 'add',
  kind: 'link',
  href: '/x/new',
  label: 'Add',
  icon: createActionIcon(ConsoleActionPlus, { 'aria-hidden': true }),
  placement: 'primary',
}
const layout: PageAction = {
  id: 'layout',
  kind: 'command',
  command: 'layout',
  label: 'Layout',
  icon: createActionIcon(ConsoleActionAdjustmentsHorizontalIcon, {
    'aria-hidden': true,
  }),
  placement: 'secondary',
}
const exportAction: PageAction = {
  id: 'export',
  kind: 'command',
  command: 'export',
  label: 'Export',
  icon: createActionIcon(ConsoleActionArrowDownFromLine, {
    'aria-hidden': true,
  }),
  placement: 'overflow',
  group: 'transfer',
}
const remove: PageAction = {
  id: 'delete',
  kind: 'overlay',
  overlay: 'x.delete',
  label: 'Delete',
  icon: createActionIcon(ConsoleActionTrash, { 'aria-hidden': true }),
  placement: 'overflow',
  tone: 'destructive',
  group: 'danger',
}

describe('placeActions', () => {
  const actions = [remove, layout, add, exportAction]

  it.each(['expanded', 'medium'] as const)(
    'keeps buttons and the menu apart on %s',
    (size) => {
      expect(placeActions(actions, size)).toEqual({
        primary: add,
        secondary: [layout],
        overflow: [remove, exportAction],
      })
    }
  )

  it('moves secondaries into the menu on compact', () => {
    expect(placeActions(actions, 'compact')).toEqual({
      primary: add,
      secondary: [],
      overflow: [remove, exportAction, layout],
    })
  })

  it('allows one primary only', () => {
    expect(() =>
      placeActions([add, { ...add, id: 'second' }], 'expanded')
    ).toThrow(/Only one primary/)
  })

  it('needs an icon on every overflow action', () => {
    const bare = { ...exportAction, icon: undefined }
    expect(() => placeActions([bare as PageAction], 'compact')).toThrow(
      /needs an icon/
    )
  })

  it('returns nothing to place for no actions', () => {
    expect(placeActions([], 'compact')).toEqual({
      primary: null,
      secondary: [],
      overflow: [],
    })
  })
})

describe('groupActions', () => {
  it('groups by group in first-seen order', () => {
    const second: PageAction = { ...exportAction, id: 'import' }
    expect(groupActions([exportAction, remove, second])).toEqual([
      [exportAction, second],
      [remove],
    ])
  })
})

describe('page action descriptors', () => {
  it.each([
    ['issues', [createIssueAction('issues'), openSearchAction('issues')]],
    ['goals', [createGoalAction('goals')]],
    [
      'issues with create disabled',
      [
        createIssueAction('issues', {
          disabled: true,
          disabledReason: 'Needs permission to create issues',
        }),
      ],
    ],
  ])(
    '%s actions keep renderable icons and serializable action data',
    (_name, actions) => {
      const data = actions.map(({ icon, ...action }) => {
        if (icon !== undefined) expect(isValidElement(icon)).toBe(true)
        return action
      })
      expect(JSON.parse(JSON.stringify(data))).toStrictEqual(data)
      expect(() => placeActions(actions, 'compact')).not.toThrow()
    }
  )
})
