import { createElement as createActionIcon } from 'react'
import {
  RefreshCw as ConsoleActionRefreshCw,
} from '@/components/ui/icons'

import { describe, expect, it } from 'vitest'

import { addAction, refreshAction } from './common-actions'

describe('common page actions', () => {
  it('builds Refresh as an overflow command, built in by default', () => {
    expect(refreshAction('sessions')).toEqual({
      id: 'sessions.refresh',
      kind: 'command',
      command: 'refresh',
      label: 'Refresh',
      icon: createActionIcon(ConsoleActionRefreshCw, { 'aria-hidden': true }),
      placement: 'overflow',
      group: 'view',
    })
    expect(refreshAction('audit', 'audit.reload')).toMatchObject({
      command: 'audit.reload',
    })
  })

  it('builds Add as the primary link', () => {
    expect(addAction('widgets', '/widgets/new', 'Register')).toMatchObject({
      id: 'widgets.add',
      kind: 'link',
      href: '/widgets/new',
      label: 'Register',
      placement: 'primary',
    })
  })
})
