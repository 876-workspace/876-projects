'use client'

import { groupLabels } from '../label-groups.js'
import {
  DEFAULT_ISSUE_DISPLAY,
  ISSUE_FILTER_FIELD_LABELS,
  ISSUE_FILTER_OPERATOR_LABELS,
  countIssueFilterConditions,
  encodeIssueFilterParam,
  type IssueDisplayState,
  type IssueFilter,
  type IssueFilterCondition,
  type Label,
  type Project,
} from '@876/projects/contracts'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'

import { InlineSearchInput } from '@/components/ui/components/inline-search-input'
import {
  ProjectsPopover,
  ProjectsPopoverContent,
  ProjectsPopoverTrigger,
} from '@/design-system/overlays/projects-popover'
import {
  ProjectsSheet,
  ProjectsSheetContent,
  ProjectsSheetTitle,
  ProjectsSheetTrigger,
} from '@/design-system/overlays/projects-sheet'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsFilterChip } from '@/design-system/primitives/projects-filter-chip'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import type { IssueGroupBy, IssueSearchParams } from '@/types/issues'

import { IssueDisplayMenu } from './issue-display-menu.js'
import { IssueFilterBuilder } from './issue-filter-builder.js'
import { QuickCreateIssueButton } from './quick-create-issue.js'
import { projectsToolbarTriggerClass } from './toolbar-trigger.js'
type MemberOption = { userId: string; label: string }
type StateOption = { key: string; label: string }

type Props = {
  action: '/issues' | '/board'
  values: IssueSearchParams
  groupBy: IssueGroupBy
  projects: readonly Project[]
  labels: readonly Label[]
  members: readonly MemberOption[]
  states?: readonly StateOption[]
  filter?: IssueFilter
  display?: IssueDisplayState
  orgId?: string
  userId?: string
  allowUngrouped?: boolean
  canCreate?: boolean
}

export const GROUP_OPTIONS: Array<{ value: IssueGroupBy; label: string }> = [
  { value: 'none', label: 'No grouping' },
  { value: 'status', label: 'Workflow state' },
  { value: 'project', label: 'Project' },
  { value: 'priority', label: 'Priority' },
  { value: 'assignee', label: 'Assignee' },
  { value: 'type', label: 'Work item type' },
  { value: 'goal', label: 'Goal' },
]

export const PRIORITY_LABELS: Record<string, string> = {
  urgent: 'Urgent',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  none: 'None',
}

export const ORDER_LABELS: Record<string, string> = {
  updated: 'Recently updated',
  created: 'Recently created',
  priority: 'Priority',
  manual: 'Manual',
}

type FilterParam =
  'github' | 'project' | 'priority' | 'assignee' | 'label' | 'order' | 'group'

type Chip = {
  key: string
  label: string
  href: string
  removeLabel?: string
}

export function IssueFilterBar({
  action,
  values,
  groupBy,
  projects,
  labels,
  members,
  states = [],
  filter,
  display = DEFAULT_ISSUE_DISPLAY,
  orgId,
  userId,
  allowUngrouped = true,
  canCreate = false,
}: Props) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [search, setSearch] = useState(values.q ?? '')
  const committedSearch = useRef(values.q ?? '')
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const groupOptions = allowUngrouped
    ? GROUP_OPTIONS
    : GROUP_OPTIONS.filter((option) => option.value !== 'none')

  function navigate(
    params: URLSearchParams,
    options?: { replace?: boolean }
  ) {
    params.delete('after')
    params.delete('before')
    const query = params.toString()
    const href = query ? `${action}?${query}` : action
    if (options?.replace) {
      router.replace(href)
    } else {
      router.push(href)
    }
  }

  function commitSearch(raw: string, options?: { replace?: boolean }) {
    if (searchTimer.current) {
      clearTimeout(searchTimer.current)
      searchTimer.current = null
    }
    const next = raw.trim()
    committedSearch.current = next
    const params = new URLSearchParams(searchParams.toString())
    if (next) {
      params.set('q', next)
    } else {
      params.delete('q')
    }
    navigate(params, options)
  }

  useEffect(() => {
    const trimmed = search.trim()
    if (trimmed === committedSearch.current) return
    searchTimer.current = setTimeout(() => {
      searchTimer.current = null
      commitSearch(search, { replace: true })
    }, 300)
    return () => {
      if (searchTimer.current) {
        clearTimeout(searchTimer.current)
        searchTimer.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])

  function hrefWithFilter(next: IssueFilter | null): string {
    const params = new URLSearchParams(searchParams.toString())
    params.delete('after')
    params.delete('before')
    if (next) params.set('f', encodeIssueFilterParam(next))
    else params.delete('f')
    const query = params.toString()
    return query ? `${action}?${query}` : action
  }

  function applyFilter(next: IssueFilter | null) {
    const params = new URLSearchParams(searchParams.toString())
    if (next) params.set('f', encodeIssueFilterParam(next))
    else params.delete('f')
    navigate(params)
  }

  function removeTopLevelFilter(index: number): IssueFilter | null {
    if (!filter) return null
    const children = filter.root.children.filter(
      (_child, childIndex) => childIndex !== index
    )
    if (children.length === 0) return null
    return { ...filter, root: { ...filter.root, children } }
  }

  function conditionLabel(condition: IssueFilterCondition): string {
    const value = conditionValueLabel(condition)
    return [
      ISSUE_FILTER_FIELD_LABELS[condition.field],
      ISSUE_FILTER_OPERATOR_LABELS[condition.operator],
      value,
    ]
      .filter(Boolean)
      .join(' ')
  }

  function isFilterValueList(
    value: IssueFilterCondition['value']
  ): value is readonly string[] | readonly number[] {
    return Array.isArray(value)
  }

  function conditionValueLabel(condition: IssueFilterCondition): string {
    const value = condition.value
    if (value === undefined) return ''
    if (isFilterValueList(value)) return value.join(', ')
    if (typeof value === 'boolean') return value ? 'yes' : 'no'
    if (typeof value === 'number') {
      if (condition.field === 'estimate') return String(value)
      return new Date(value * 1000).toISOString().slice(0, 10)
    }
    switch (condition.field) {
      case 'status':
        return states.find((state) => state.key === value)?.label ?? value
      case 'priority':
        return PRIORITY_LABELS[value] ?? value
      case 'assignee':
      case 'creator':
        return members.find((member) => member.userId === value)?.label ?? value
      case 'project':
        return projects.find((project) => project.id === value)?.name ?? value
      case 'label':
        return labels.find((label) => label.id === value)?.name ?? value
      default:
        return value
    }
  }

  function hrefWithout(paramKey: string) {
    const params = new URLSearchParams(searchParams.toString())
    params.delete(paramKey)
    params.delete('after')
    params.delete('before')
    const query = params.toString()
    return query ? `${action}?${query}` : action
  }

  function handleSelectChange(paramKey: FilterParam, nextValue: string) {
    const params = new URLSearchParams(searchParams.toString())
    if (nextValue === '') {
      params.delete(paramKey)
    } else {
      params.set(paramKey, nextValue)
    }
    navigate(params)
  }

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault()
    commitSearch(search)
  }

  const chips: Chip[] = []
  if (values.github)
    chips.push({
      key: 'github',
      label: `GitHub: ${values.github}`,
      href: hrefWithout('github'),
    })
  if (values.project) {
    const projectName =
      projects.find((project) => project.id === values.project)?.name ??
      values.project
    chips.push({
      key: 'project',
      label: `Project: ${projectName}`,
      href: hrefWithout('project'),
    })
  }
  if (values.priority) {
    chips.push({
      key: 'priority',
      label: `Priority: ${PRIORITY_LABELS[values.priority] ?? values.priority}`,
      href: hrefWithout('priority'),
    })
  }
  if (values.assignee) {
    const assigneeLabel =
      members.find((member) => member.userId === values.assignee)?.label ??
      values.assignee
    chips.push({
      key: 'assignee',
      label: `Assignee: ${assigneeLabel}`,
      href: hrefWithout('assignee'),
    })
  }
  if (values.label) {
    const labelName =
      labels.find((label) => label.id === values.label)?.name ?? values.label
    chips.push({
      key: 'label',
      label: `Label: ${labelName}`,
      href: hrefWithout('label'),
    })
  }
  if (values.order) {
    chips.push({
      key: 'order',
      label: `Order: ${ORDER_LABELS[values.order] ?? values.order}`,
      href: hrefWithout('order'),
    })
  }
  const groupParam = searchParams.get('group')
  if (groupParam) {
    const groupLabel =
      GROUP_OPTIONS.find((option) => option.value === groupParam)?.label ??
      groupParam
    chips.push({
      key: 'group',
      label: `Group: ${groupLabel}`,
      href: hrefWithout('group'),
    })
  }

  if (filter) {
    filter.root.children.forEach((child, index) => {
      if (child.kind === 'condition') {
        chips.push({
          key: `filter-${index}`,
          label: `Filter: ${conditionLabel(child)}`,
          href: hrefWithFilter(removeTopLevelFilter(index)),
          removeLabel: `Remove filter condition ${index + 1}`,
        })
      } else {
        chips.push({
          key: `filter-${index}`,
          label: `Filter group: ${countIssueFilterConditions({
            v: 1,
            root: child,
          })} conditions (${child.op.toUpperCase()})`,
          href: hrefWithFilter(removeTopLevelFilter(index)),
          removeLabel: `Remove filter group ${index + 1}`,
        })
      }
    })
  }

  const triggerLabel =
    chips.length > 0 ? `Filters · ${chips.length}` : 'Filters'
  const current = {
    github: values.github ?? '',
    project: values.project ?? '',
    priority: values.priority ?? '',
    assignee: values.assignee ?? '',
    label: values.label ?? '',
    order: values.order ?? '',
    group: groupBy,
  }

  const filterPanel = (
    <div className="grid gap-3">
      <FilterFields
        current={current}
        projects={projects}
        labels={labels}
        members={members}
        groupOptions={groupOptions}
        onSelect={handleSelectChange}
      />
      <div className="border-line border-t pt-3">
        <IssueFilterBuilder
          key={values.f ?? 'no-filter'}
          filter={filter}
          states={states}
          projects={projects}
          labels={labels}
          members={members}
          onApply={applyFilter}
        />
      </div>
    </div>
  )

  return (
    <div className="mb-4 space-y-2">
      <div className="flex items-center gap-2">
        <div className="hidden sm:block">
          <ProjectsPopover>
            <ProjectsPopoverTrigger className={projectsToolbarTriggerClass()}>
              {triggerLabel}
            </ProjectsPopoverTrigger>
            <ProjectsPopoverContent
              align="start"
              className="max-h-[70vh] w-96 overflow-y-auto"
            >
              {filterPanel}
            </ProjectsPopoverContent>
          </ProjectsPopover>
        </div>
        <div className="sm:hidden">
          <ProjectsSheet>
            <ProjectsSheetTrigger className={projectsToolbarTriggerClass()}>
              {triggerLabel}
            </ProjectsSheetTrigger>
            <ProjectsSheetContent
              side="bottom"
              className="max-h-[85svh] overflow-y-auto"
            >
              <ProjectsSheetTitle>Filters</ProjectsSheetTitle>
              <div className="mt-3">{filterPanel}</div>
            </ProjectsSheetContent>
          </ProjectsSheet>
        </div>
        <IssueDisplayMenu
          action={action}
          display={display}
          orgId={orgId}
          userId={userId}
          allowUngrouped={allowUngrouped}
        />
        {canCreate ? (
          <QuickCreateIssueButton
            context={{
              ...(values.project ? { projectId: values.project } : {}),
              ...(values.assignee ? { assigneeUserId: values.assignee } : {}),
              ...(values.status &&
              values.status !== 'all' &&
              values.status !== 'active'
                ? { status: values.status }
                : {}),
            }}
          />
        ) : null}
        <form
          onSubmit={handleSearchSubmit}
          role="search"
          className="min-w-0 flex-1"
        >
          {values.view && values.view !== 'all' ? (
            <input type="hidden" name="view" value={values.view} />
          ) : null}
          {values.archived ? (
            <input type="hidden" name="archived" value={values.archived} />
          ) : null}

          <InlineSearchInput
            name="q"
            value={search}
            onChange={(value) => setSearch(value)}
            placeholder="Title or identifier"
            ariaLabel="Search issues"
            className="w-full sm:max-w-xs"
          />
        </form>
      </div>
      {chips.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {chips.map((chip) => (
            <ProjectsFilterChip
              key={chip.key}
              label={chip.label}
              removeHref={chip.href}
              removeLabel={chip.removeLabel ?? `Remove ${chip.key} filter`}
            />
          ))}
          <ProjectsButton variant="ghost" size="sm" href={action}>
            Clear all
          </ProjectsButton>
        </div>
      ) : null}
    </div>
  )
}

function FilterFields({
  current,
  projects,
  labels,
  members,
  groupOptions,
  onSelect,
}: {
  current: Record<FilterParam, string>
  projects: readonly Project[]
  labels: readonly Label[]
  members: readonly MemberOption[]
  groupOptions: Array<{ value: IssueGroupBy; label: string }>
  onSelect: (paramKey: FilterParam, value: string) => void
}) {
  const { ungrouped: ungroupedLabels, groups: labelGroups } =
    groupLabels(labels)
  return (
    <div className="grid gap-3">
      <FilterSelect
        label="GitHub"
        value={current.github}
        onChange={(value) => onSelect('github', value)}
      >
        <option value="">All work items</option>
        <option value="linked">Linked</option>
        <option value="not-linked">Not linked</option>
        <option value="open">Open</option>
        <option value="closed">Closed</option>
      </FilterSelect>
      <FilterSelect
        label="Project"
        value={current.project}
        onChange={(value) => onSelect('project', value)}
      >
        <option value="">All projects</option>
        {projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
          </option>
        ))}
      </FilterSelect>

      <FilterSelect
        label="Priority"
        value={current.priority}
        onChange={(value) => onSelect('priority', value)}
      >
        <option value="">All priorities</option>
        <option value="urgent">Urgent</option>
        <option value="high">High</option>
        <option value="medium">Medium</option>
        <option value="low">Low</option>
        <option value="none">None</option>
      </FilterSelect>

      <FilterSelect
        label="Assignee"
        value={current.assignee}
        onChange={(value) => onSelect('assignee', value)}
      >
        <option value="">All assignees</option>
        {members.map((member) => (
          <option key={member.userId} value={member.userId}>
            {member.label}
          </option>
        ))}
      </FilterSelect>

      <FilterSelect
        label="Label"
        value={current.label}
        onChange={(value) => onSelect('label', value)}
      >
        <option value="">All labels</option>
        {ungroupedLabels.map((label) => (
          <option key={label.id} value={label.id}>
            {label.name}
          </option>
        ))}
        {labelGroups.map(({ group, children }) => (
          <optgroup key={group.id} label={group.name}>
            <option value={group.id}>Any {group.name}</option>
            {children.map((label) => (
              <option key={label.id} value={label.id}>
                {label.name}
              </option>
            ))}
          </optgroup>
        ))}
      </FilterSelect>

      <FilterSelect
        label="Order"
        value={current.order}
        onChange={(value) => onSelect('order', value)}
      >
        <option value="">Default order</option>
        <option value="updated">Recently updated</option>
        <option value="created">Recently created</option>
        <option value="priority">Priority</option>
        <option value="manual">Manual</option>
      </FilterSelect>

      <FilterSelect
        label="Group"
        value={current.group}
        onChange={(value) => onSelect('group', value)}
      >
        {groupOptions.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </FilterSelect>
    </div>
  )
}

function FilterSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  return (
    <label className="block space-y-1">
      <span className="text-fg-muted text-caption font-medium">{label}</span>
      <ProjectsNativeSelect
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full"
        aria-label={label}
      >
        {children}
      </ProjectsNativeSelect>
    </label>
  )
}
