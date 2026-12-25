'use client'

import type { Issue } from '@876/projects/contracts'

import { Card } from '@/design-system/data/card'
import { Checkbox } from '@/design-system/forms/checkbox'
import { useResourceViewContext } from '@/design-system/views'
import { formatDate } from '@/features/projects/format-date'
import { useIssueSelection } from '@/features/projects/issue-selection'
import { personLabel } from '@/lib/people/display'

import {
  IssueLabels,
  IssuePriorityText,
  IssueStatusBadge,
  IssueTitle,
} from './issue-columns'
import { projectName } from './issue-groups'
import { useIssueHref } from './issue-href'
import { IssueRowMenu, useIssueRowMenus } from './issue-row-menu'
import { useIssuesContext } from './issues-context'
import { useIssueGroups } from './use-issue-groups'

/** One line per Issue: the title leads and the view's fields follow it. */
export function IssuesListLayout({ issues }: { issues: Issue[] }) {
  const view = useResourceViewContext()
  const groups = useIssueGroups(issues)
  if (!groups)
    return (
      <Card className="py-2">
        <IssueRows issues={issues} />
      </Card>
    )
  return (
    <Card className="gap-0 py-2">
      {groups.map((group) => {
        const collapsed = view.collapsedGroups.includes(group.key)
        return (
          <section key={group.key} aria-label={group.valueLabel}>
            <h2 className="text-small font-medium">
              <button
                type="button"
                aria-expanded={!collapsed}
                className="hover:bg-hover px-card flex min-h-9 w-full items-center gap-2 outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus) focus-visible:ring-inset"
                onClick={() => view.toggleGroupCollapse(group.key)}
              >
                {group.valueLabel}
                <span className="text-fg-muted font-normal tabular-nums">
                  {group.count}
                </span>
              </button>
            </h2>
            {collapsed ? null : <IssueRows issues={group.rows} />}
          </section>
        )
      })}
    </Card>
  )
}

function IssueRows({ issues }: { issues: readonly Issue[] }) {
  const view = useResourceViewContext()
  const { reference } = useIssuesContext()
  const hrefFor = useIssueHref()
  const selection = useIssueSelection()
  const { setOpenId } = useIssueRowMenus()
  const shows = (column: string) => view.activeColumns.includes(column)
  return (
    <ul className="m-0 list-none p-0">
      {issues.map((issue) => {
        const selected = selection.selectedIds.has(issue.id)
        return (
          <li
            key={issue.id}
            data-issue-id={issue.id}
            data-state={selected ? 'selected' : undefined}
            tabIndex={0}
            className="group/row border-divider hover:bg-hover data-[state=selected]:bg-accent-soft px-card flex min-h-11 items-center gap-3 border-b py-1.5 outline-none last:border-b-0 focus-visible:ring-2 focus-visible:ring-(--console-focus) focus-visible:ring-inset"
            onFocus={() => selection.highlight(issue.id)}
            onContextMenu={(event) => {
              event.preventDefault()
              setOpenId(issue.id)
            }}
            onKeyDown={(event) => {
              if (event.target !== event.currentTarget || event.shiftKey) return
              const step =
                event.key === 'ArrowDown' || event.key === 'j'
                  ? 1
                  : event.key === 'ArrowUp' || event.key === 'k'
                    ? -1
                    : 0
              if (event.key === 'Enter') {
                event.preventDefault()
                event.currentTarget
                  .querySelector<HTMLAnchorElement>('a[href]')
                  ?.click()
              }
              if (!step) return
              const rows = Array.from(
                event.currentTarget
                  .closest('[data-slot="issue-selection"]')!
                  .querySelectorAll<HTMLElement>('[data-issue-id]')
              )
              const next = rows[rows.indexOf(event.currentTarget) + step]
              if (!next) return
              event.preventDefault()
              next.focus()
            }}
          >
            <Checkbox
              checked={selected}
              aria-label={`Select ${issue.identifier}`}
              onCheckedChange={() => selection.toggle(issue.id)}
            />
            {shows('identifier') ? (
              <span className="text-fg-muted text-caption w-20 shrink-0 font-mono tabular-nums">
                {issue.identifier}
              </span>
            ) : null}
            <span className="text-body min-w-0 flex-1">
              <IssueTitle issue={issue} href={hrefFor(issue.identifier)} />
            </span>
            <span className="text-fg-muted text-small flex shrink-0 items-center gap-3 max-md:hidden">
              {shows('labels') && issue.labels.length ? (
                <IssueLabels issue={issue} />
              ) : null}
              {shows('priority') && issue.priority !== 'none' ? (
                <IssuePriorityText issue={issue} />
              ) : null}
              {shows('project') && issue.projectId ? (
                <span>{projectName(issue, reference.projects)}</span>
              ) : null}
              {shows('assignee') && issue.assigneeUserId ? (
                <span>
                  {personLabel(reference.userLabels, issue.assigneeUserId, '')}
                </span>
              ) : null}
              {shows('estimate') && issue.estimate !== null ? (
                <span>
                  <span className="sr-only">Estimate: </span>
                  {issue.estimate}
                </span>
              ) : null}
              {shows('dueDate') && issue.dueDate !== null ? (
                <span>Due {formatDate(issue.dueDate)}</span>
              ) : null}
              {shows('subIssueProgress') && issue.subIssueCount ? (
                <span>
                  <span className="sr-only">Sub-issues: </span>
                  {issue.subIssueCount}
                </span>
              ) : null}
              {shows('updated') ? (
                <span>{formatDate(issue.updatedAt)}</span>
              ) : null}
              {shows('status') ? <IssueStatusBadge issue={issue} /> : null}
            </span>
            <IssueRowMenu issue={issue} />
          </li>
        )
      })}
    </ul>
  )
}
