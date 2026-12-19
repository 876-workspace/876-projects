import { createElement as createActionIcon } from 'react'
import {
  Plus as ConsoleActionPlus,
  RefreshCw as ConsoleActionRefreshCw,
} from '@/components/ui/icons'

import type { PageAction } from './types'

/**
 * Refresh, in the `⋯` menu. `command` defaults to the built-in `refresh`
 * (`router.refresh()`); a client-loaded list registers its own command with
 * `useActionCommands` and passes its name.
 */
export function refreshAction(
  scope: string,
  command: string = 'refresh'
): PageAction {
  return {
    id: `${scope}.refresh`,
    kind: 'command',
    command,
    label: 'Refresh',
    icon: createActionIcon(ConsoleActionRefreshCw, { 'aria-hidden': true }),
    placement: 'overflow',
    group: 'view',
  }
}

/** The list's Add, as the primary: an icon on phones, a button elsewhere. */
export function addAction(
  scope: string,
  href: string,
  label = 'Add',
  opts: { disabled?: boolean; disabledReason?: string } = {}
): PageAction {
  return {
    id: `${scope}.add`,
    kind: 'link',
    href,
    label,
    icon: createActionIcon(ConsoleActionPlus, { 'aria-hidden': true }),
    placement: 'primary',
    ...opts,
  }
}
