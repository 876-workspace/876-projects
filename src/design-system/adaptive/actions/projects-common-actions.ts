import { createElement as createActionIcon } from 'react'
import {
  Plus as ProjectsActionPlus,
  RefreshCw as ProjectsActionRefresh,
  SearchIcon as ProjectsActionSearch,
} from '@/components/ui/icons'

import type { ActionIcon, PageAction } from './types'

/**
 * Icons are created once, at module scope. A descriptor built during a client
 * component's render would otherwise carry an icon element with its owner,
 * which the phone actions registry cannot compare as JSON in development.
 */
const PLUS_ICON: ActionIcon = createActionIcon(ProjectsActionPlus, {
  'aria-hidden': true,
})
const REFRESH_ICON: ActionIcon = createActionIcon(ProjectsActionRefresh, {
  'aria-hidden': true,
})
const SEARCH_ICON: ActionIcon = createActionIcon(ProjectsActionSearch, {
  'aria-hidden': true,
})

/** The command the shell registers to open Projects search. */
export const OPEN_SEARCH_COMMAND = 'projects.search'

/**
 * Create issue, as a page's primary. Pages pass it only when the caller may
 * create issues; `/issues/new` keeps its own guard.
 */
export function createIssueAction(
  scope: string,
  opts: { href?: string; disabled?: boolean; disabledReason?: string } = {}
): PageAction {
  const { href = '/issues/new', ...rest } = opts
  return {
    id: `${scope}.create-issue`,
    kind: 'link',
    href,
    label: 'New issue',
    icon: PLUS_ICON,
    placement: 'primary',
    ...rest,
  }
}

/** Create goal, as a page's primary; `/goals/new` keeps its own guard. */
export function createGoalAction(
  scope: string,
  opts: { href?: string; disabled?: boolean; disabledReason?: string } = {}
): PageAction {
  const { href = '/goals/new', ...rest } = opts
  return {
    id: `${scope}.create-goal`,
    kind: 'link',
    href,
    label: 'New goal',
    icon: PLUS_ICON,
    placement: 'primary',
    ...rest,
  }
}

/**
 * Open search, as a secondary command. The shell registers
 * `OPEN_SEARCH_COMMAND` with `useActionCommands`.
 */
export function openSearchAction(scope: string): PageAction {
  return {
    id: `${scope}.search`,
    kind: 'command',
    command: OPEN_SEARCH_COMMAND,
    label: 'Search',
    icon: SEARCH_ICON,
    placement: 'secondary',
  }
}

/**
 * A list's create action, as the primary: an icon on phones, a button
 * elsewhere. Like Console's `addAction`, with a shared icon so server and
 * client components can both build it.
 */
export function newAction(
  scope: string,
  href: string,
  label: string,
  opts: { disabled?: boolean; disabledReason?: string } = {}
): PageAction {
  return {
    id: `${scope}.add`,
    kind: 'link',
    href,
    label,
    icon: PLUS_ICON,
    placement: 'primary',
    ...opts,
  }
}

/**
 * Refresh, in the `⋯` menu. Like Console's `refreshAction`, with a shared
 * icon; `command` defaults to the built-in `refresh` (`router.refresh()`).
 */
export function reloadAction(
  scope: string,
  command: string = 'refresh'
): PageAction {
  return {
    id: `${scope}.refresh`,
    kind: 'command',
    command,
    label: 'Refresh',
    icon: REFRESH_ICON,
    placement: 'overflow',
    group: 'view',
  }
}
