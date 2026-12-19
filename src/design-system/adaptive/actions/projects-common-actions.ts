import { createElement as createActionIcon } from 'react'
import {
  Plus as ProjectsActionPlus,
  SearchIcon as ProjectsActionSearch,
} from '@/components/ui/icons'

import type { PageAction } from './types'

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
    icon: createActionIcon(ProjectsActionPlus, { 'aria-hidden': true }),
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
    icon: createActionIcon(ProjectsActionPlus, { 'aria-hidden': true }),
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
    icon: createActionIcon(ProjectsActionSearch, { 'aria-hidden': true }),
    placement: 'secondary',
  }
}
