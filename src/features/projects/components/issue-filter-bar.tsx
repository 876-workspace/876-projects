'use client'

import { groupLabels } from '../label-groups.js'
import {
  DEFAULT_ISSUE_DISPLAY,
  ISSUE_DISPLAY_GROUP_LABELS,
  ISSUE_DISPLAY_ORDER_LABELS,
  ISSUE_DISPLAY_PROPERTIES,
  ISSUE_DISPLAY_PROPERTIES_LABELS,
  ISSUE_FILTER_FIELD_LABELS,
  ISSUE_FILTER_OPERATOR_LABELS,
  ISSUE_ORDERS,
  countIssueFilterConditions,
  encodeIssueDisplayParam,
  type IssueDisplayProperty,
  type IssueDisplayState,
  type IssueFilter,
  type IssueFilterCondition,
  type IssueOrder,
  type Label,
  type Project,
} from '@876/projects/contracts'
import { writeWorkspaceFilter } from '@/features/projects/saved-views/workspace-saved-view'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'

import { cn } from '@/lib/utils'
import {
  CheckIcon,
  ChevronsUpDown,
  EyeOff,
  RectangleGroup,
} from '@/components/ui/icons'
import {
  ActiveFilterChips,
  FilterField,
  ListFilterMenu,
  ListMenuButton,
  type ActiveFilterChip,
} from '@/components/patterns/list-filter-menu'
import {
  ListViewSwitcher,
  useListViewPreferenceContext,
} from '@/design-system/data/list-view-switcher'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { PageTitle } from '@/design-system/layout/page'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Checkbox } from '@/design-system/forms/checkbox'
import { InlineSearchInput } from '@/design-system/forms/inline-search-input'
import { NativeSelect } from '@/design-system/forms/native-select'
import type { IssueGroupBy, IssueSearchParams } from '@/types/issues'

import {
  displayStatesEqual,
  loadIssueDisplayPreference,
  saveIssueDisplayPreference,
} from '../issue-display.js'
import { IssueDisplayMenu } from './issue-display-menu.js'
import { IssueFilterBuilder } from './issue-filter-builder.js'
import { QuickCreateIssueButton } from './quick-create-issue.js'

type MemberOption = { userId: string; label: string }
type StateOption = { key: string; label: string }
type StatusOption = { value: string; label: string }

type Props = {
  action: '/issues' | '/board'
  values: IssueSearchParams
  groupBy: IssueGroupBy
  projects: readonly Project[]
  labels: readonly Label[]
  members: readonly MemberOption[]
  states?: readonly StateOption[]
  statusOptions?: readonly StatusOption[]
  statusInHeading?: boolean
  defaultStatus?: string
  filter?: IssueFilter
  display?: IssueDisplayState
  hasSavedView?: boolean
  orgId?: string
  userId?: string
  allowUngrouped?: boolean
  canCreate?: boolean
  /** When set, wraps the controls in the adaptive `PageHeader`. */
  title?: string
  titleView?: ReactNode
  description?: string
  primaryLabel?: string
  primaryHref?: string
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
  | 'status'
  | 'github'
  | 'project'
  | 'priority'
  | 'assignee'
  | 'label'
  | 'order'
  | 'group'

const CLEARABLE_FILTER_PARAMS = [
  'status',
  'github',
  'project',
  'priority',
  'assignee',
  'label',
  'order',
  'group',
  'f',
  'after',
  'before',
] as const

export function IssueFilterBar({
  action,
  values,
  groupBy,
  projects,
  labels,
  members,
  states = [],
  statusOptions,
  statusInHeading = false,
  defaultStatus = action === '/board' ? 'active' : 'all',
  filter,
  display = DEFAULT_ISSUE_DISPLAY,
  hasSavedView = false,
  orgId,
  userId,
  allowUngrouped = true,
  canCreate = false,
  title,
  titleView,
  description,
  primaryLabel,
  primaryHref,
}: Props) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const viewContext = useListViewPreferenceContext()
  const showViewSwitcher = action === '/issues' && viewContext !== null
  const isGridView = showViewSwitcher && viewContext.view === 'grid'
  const [search, setSearch] = useState(values.q ?? '')
  const committedSearch = useRef(values.q ?? '')
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const groupOptions = allowUngrouped
    ? GROUP_OPTIONS
    : GROUP_OPTIONS.filter((option) => option.value !== 'none')

  useEffect(() => {
    if (hasSavedView || !isGridView || !orgId || !userId) return
    if (searchParams.get('d')) return
    if (
      searchParams.get('group') ||
      searchParams.get('order') ||
      searchParams.get('f')
    )
      return
    const stored = loadIssueDisplayPreference(orgId, userId)
    if (!stored || displayStatesEqual(stored, display)) return
    const params = new URLSearchParams(searchParams.toString())
    params.set('d', encodeIssueDisplayParam(stored))
    if (stored.group === 'none') params.delete('group')
    else params.set('group', stored.group)
    if (stored.order === 'updated') params.delete('order')
    else params.set('order', stored.order)
    const query = params.toString()
    router.replace(query ? `${action}?${query}` : action)
  }, [
    hasSavedView,
    isGridView,
    action,
    display,
    orgId,
    router,
    searchParams,
    userId,
  ])

  function updateDisplay(next: IssueDisplayState) {
    saveIssueDisplayPreference(orgId, userId, next)
    const params = new URLSearchParams(searchParams.toString())
    params.delete('after')
    params.delete('before')
    params.set('d', encodeIssueDisplayParam(next))
    if (next.group === 'none') params.delete('group')
    else params.set('group', next.group)
    if (next.order === 'updated') params.delete('order')
    else params.set('order', next.order)
    const query = params.toString()
    router.push(query ? `${action}?${query}` : action)
  }

  function toggleDisplayProperty(property: IssueDisplayProperty) {
    const selected = new Set(display.properties)
    if (selected.has(property)) selected.delete(property)
    else selected.add(property)
    if (selected.size === 0) return
    updateDisplay({
      ...display,
      properties: ISSUE_DISPLAY_PROPERTIES.filter((entry) =>
        selected.has(entry)
      ),
    })
  }

  function navigate(params: URLSearchParams, options?: { replace?: boolean }) {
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

  function workingFilterParams(next: IssueFilter | null) {
    return writeWorkspaceFilter(
      new URLSearchParams(searchParams.toString()),
      next,
      hasSavedView ? values.view : undefined
    )
  }

  function hrefWithFilter(next: IssueFilter | null): string {
    const query = workingFilterParams(next).toString()
    return query ? `${action}?${query}` : action
  }

  function applyFilter(next: IssueFilter | null) {
    navigate(workingFilterParams(next))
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

  function clearAllHref() {
    const params = new URLSearchParams(searchParams.toString())
    for (const key of CLEARABLE_FILTER_PARAMS) {
      if (key !== 'status' || !statusInHeading) params.delete(key)
    }
    writeWorkspaceFilter(params, null, hasSavedView ? values.view : undefined)
    const query = params.toString()
    return query ? `${action}?${query}` : action
  }

  function handleSelectChange(paramKey: FilterParam, nextValue: string) {
    const params = new URLSearchParams(searchParams.toString())
    if (
      nextValue === '' ||
      (paramKey === 'status' && nextValue === defaultStatus)
    ) {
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

  const chips: ActiveFilterChip[] = []
  if (
    !statusInHeading &&
    statusOptions &&
    statusOptions.length > 0 &&
    values.status &&
    values.status !== defaultStatus
  ) {
    const statusLabel =
      statusOptions.find((opt) => opt.value === values.status)?.label ??
      values.status
    chips.push({
      id: 'status',
      field: 'State',
      value: statusLabel,
      removeHref: hrefWithout('status'),
      removeLabel: 'Remove state filter',
    })
  }
  if (values.github) {
    chips.push({
      id: 'github',
      field: 'GitHub',
      value: values.github,
      removeHref: hrefWithout('github'),
      removeLabel: 'Remove github filter',
    })
  }
  if (values.project) {
    const projectName =
      projects.find((project) => project.id === values.project)?.name ??
      values.project
    chips.push({
      id: 'project',
      field: 'Project',
      value: projectName,
      removeHref: hrefWithout('project'),
      removeLabel: 'Remove project filter',
    })
  }
  if (values.priority) {
    chips.push({
      id: 'priority',
      field: 'Priority',
      value: PRIORITY_LABELS[values.priority] ?? values.priority,
      removeHref: hrefWithout('priority'),
      removeLabel: 'Remove priority filter',
    })
  }
  if (values.assignee && values.view !== 'mine') {
    const assigneeLabel =
      members.find((member) => member.userId === values.assignee)?.label ??
      values.assignee
    chips.push({
      id: 'assignee',
      field: 'Assignee',
      value: assigneeLabel,
      removeHref: hrefWithout('assignee'),
      removeLabel: 'Remove assignee filter',
    })
  }
  if (values.label) {
    const labelName =
      labels.find((label) => label.id === values.label)?.name ?? values.label
    chips.push({
      id: 'label',
      field: 'Label',
      value: labelName,
      removeHref: hrefWithout('label'),
      removeLabel: 'Remove label filter',
    })
  }
  if (values.order) {
    chips.push({
      id: 'order',
      field: 'Order',
      value: ORDER_LABELS[values.order] ?? values.order,
      removeHref: hrefWithout('order'),
      removeLabel: 'Remove order filter',
    })
  }
  const groupParam = searchParams.get('group')
  if (groupParam) {
    const groupLabel =
      GROUP_OPTIONS.find((option) => option.value === groupParam)?.label ??
      groupParam
    chips.push({
      id: 'group',
      field: 'Group',
      value: groupLabel,
      removeHref: hrefWithout('group'),
      removeLabel: 'Remove group filter',
    })
  }

  if (filter) {
    filter.root.children.forEach((child, index) => {
      if (child.kind === 'condition') {
        chips.push({
          id: `filter-${index}`,
          field: 'Filter',
          value: conditionLabel(child),
          removeHref: hrefWithFilter(removeTopLevelFilter(index)),
          removeLabel: `Remove filter condition ${index + 1}`,
        })
      } else {
        chips.push({
          id: `filter-${index}`,
          field: 'Filter group',
          value: `${countIssueFilterConditions({
            v: 1,
            root: child,
          })} conditions (${child.op.toUpperCase()})`,
          removeHref: hrefWithFilter(removeTopLevelFilter(index)),
          removeLabel: `Remove filter group ${index + 1}`,
        })
      }
    })
  }

  const current: Record<FilterParam, string> = {
    status: values.status ?? defaultStatus,
    github: values.github ?? '',
    project: values.project ?? '',
    priority: values.priority ?? '',
    assignee: values.assignee ?? '',
    label: values.label ?? '',
    order: values.order ?? '',
    group: groupBy,
  }

  const clearHref = clearAllHref()

  const searchControl = (
    <form onSubmit={handleSearchSubmit} role="search" className="min-w-0">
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
        placeholder="Search issues"
        ariaLabel="Search issues"
        className="w-full md:w-56"
      />
    </form>
  )

  const hiddenPropertyCount =
    ISSUE_DISPLAY_PROPERTIES.length - display.properties.length

  const controls = (
    <>
      {showViewSwitcher ? (
        <ListViewSwitcher
          value={viewContext.view}
          options={viewContext.options}
          onValueChange={viewContext.setView}
          disabled={viewContext.pending}
        />
      ) : null}
      {isGridView ? (
        <ListMenuButton
          label="Hide fields"
          count={hiddenPropertyCount}
          icon={
            <EyeOff
              aria-hidden="true"
              className="text-fg-muted size-3.5 shrink-0"
            />
          }
          contentClassName="w-64"
        >
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-fg-muted text-caption font-medium">
                Visible columns
              </span>
              {hiddenPropertyCount > 0 ? (
                <button
                  type="button"
                  onClick={() =>
                    updateDisplay({
                      ...display,
                      properties: [...ISSUE_DISPLAY_PROPERTIES],
                    })
                  }
                  className="text-fg-muted hover:text-fg text-caption cursor-pointer font-medium underline-offset-4 hover:underline"
                >
                  Show all
                </button>
              ) : null}
            </div>
            <div className="flex flex-col gap-1.5">
              {ISSUE_DISPLAY_PROPERTIES.map((property) => {
                const checked = display.properties.includes(property)
                return (
                  <label
                    key={property}
                    className="text-fg text-small hover:bg-hover rounded-control flex cursor-pointer items-center gap-2.5 px-1.5 py-1 transition-colors"
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={() => toggleDisplayProperty(property)}
                    />
                    <span>{ISSUE_DISPLAY_PROPERTIES_LABELS[property]}</span>
                  </label>
                )
              })}
            </div>
            <div className="border-divider flex flex-col gap-1.5 border-t pt-2.5">
              <label className="text-fg text-small hover:bg-hover rounded-control flex cursor-pointer items-center gap-2.5 px-1.5 py-1 transition-colors">
                <Checkbox
                  checked={display.showSubIssues}
                  onCheckedChange={(checked) =>
                    updateDisplay({ ...display, showSubIssues: checked })
                  }
                />
                <span>Show sub-issues</span>
              </label>
              <label className="text-fg text-small hover:bg-hover rounded-control flex cursor-pointer items-center gap-2.5 px-1.5 py-1 transition-colors">
                <Checkbox
                  checked={display.showEmptyGroups}
                  onCheckedChange={(checked) =>
                    updateDisplay({ ...display, showEmptyGroups: checked })
                  }
                />
                <span>Show empty groups</span>
              </label>
            </div>
          </div>
        </ListMenuButton>
      ) : null}
      <ListFilterMenu
        label="Filter"
        activeCount={chips.length}
        clearHref={chips.length > 0 ? clearHref : undefined}
        contentClassName="w-[min(24rem,calc(100vw-2rem))]"
      >
        {statusInHeading ? searchControl : null}
        <FilterFields
          current={current}
          statusOptions={statusInHeading ? undefined : statusOptions}
          projects={projects}
          labels={labels}
          members={members}
          groupOptions={groupOptions}
          onSelect={handleSelectChange}
        />
        <div className="border-line border-t pt-3">
          <IssueFilterBuilder
            key={values.f ?? values.view ?? 'no-filter'}
            filter={filter}
            states={states}
            projects={projects}
            labels={labels}
            members={members}
            onApply={applyFilter}
          />
        </div>
      </ListFilterMenu>
      {isGridView ? (
        <>
          <ListMenuButton
            label={
              display.group === 'none'
                ? 'Group'
                : `Group: ${ISSUE_DISPLAY_GROUP_LABELS[display.group]}`
            }
            ariaLabel="Group issues"
            icon={
              <RectangleGroup
                aria-hidden="true"
                className="text-fg-muted size-3.5 shrink-0"
              />
            }
            contentClassName="w-56"
          >
            <div
              role="radiogroup"
              aria-label="Group issues by"
              className="flex flex-col gap-1"
            >
              {groupOptions.map((option) => {
                const active = display.group === option.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() =>
                      updateDisplay({ ...display, group: option.value })
                    }
                    className={cn(
                      'text-small rounded-control flex cursor-pointer items-center justify-between px-2.5 py-1.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)',
                      active
                        ? 'bg-accent-soft text-fg font-medium'
                        : 'text-fg hover:bg-hover'
                    )}
                  >
                    <span>{option.label}</span>
                    {active ? (
                      <CheckIcon
                        aria-hidden="true"
                        className="text-accent-fg size-3.5 shrink-0"
                      />
                    ) : null}
                  </button>
                )
              })}
            </div>
          </ListMenuButton>
          <ListMenuButton
            label={
              display.order === 'updated'
                ? 'Sort'
                : ISSUE_DISPLAY_ORDER_LABELS[display.order]
            }
            ariaLabel="Sort issues"
            icon={
              <ChevronsUpDown
                aria-hidden="true"
                className="text-fg-muted size-3.5 shrink-0"
              />
            }
            contentClassName="w-56"
          >
            <div
              role="radiogroup"
              aria-label="Sort issues by"
              className="flex flex-col gap-1"
            >
              {ISSUE_ORDERS.map((order: IssueOrder) => {
                const active = display.order === order
                return (
                  <button
                    key={order}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => updateDisplay({ ...display, order })}
                    className={cn(
                      'text-small rounded-control flex cursor-pointer items-center justify-between px-2.5 py-1.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)',
                      active
                        ? 'bg-accent-soft text-fg font-medium'
                        : 'text-fg hover:bg-hover'
                    )}
                  >
                    <span>{ISSUE_DISPLAY_ORDER_LABELS[order]}</span>
                    {active ? (
                      <CheckIcon
                        aria-hidden="true"
                        className="text-accent-fg size-3.5 shrink-0"
                      />
                    ) : null}
                  </button>
                )
              })}
            </div>
          </ListMenuButton>
        </>
      ) : (
        <IssueDisplayMenu
          action={action}
          display={display}
          orgId={orgId}
          userId={userId}
          allowUngrouped={allowUngrouped}
          hasSavedView={hasSavedView}
        />
      )}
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
    </>
  )

  const activeFilterChips =
    chips.length > 0 ? (
      <ActiveFilterChips chips={chips} clearHref={clearHref} />
    ) : undefined

  if (titleView) {
    return (
      <PageHeader.Root>
        <PageHeader.Title>
          {titleView}
          <p className="sr-only">{description}</p>
        </PageHeader.Title>
        <PageHeader.Actions
          actions={
            primaryLabel && primaryHref
              ? [newAction('issues', primaryHref, primaryLabel)]
              : []
          }
        />
        <PageHeader.Controls>
          {statusInHeading ? undefined : searchControl}
          {controls}
          {activeFilterChips}
        </PageHeader.Controls>
      </PageHeader.Root>
    )
  }

  if (title) {
    return (
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>{title}</PageTitle>
          <p className="sr-only">{description}</p>
        </PageHeader.Title>
        <PageHeader.Actions
          actions={
            primaryLabel && primaryHref
              ? [newAction('issues', primaryHref, primaryLabel)]
              : []
          }
        />
        <PageHeader.Controls>
          {statusInHeading ? undefined : searchControl}
          {controls}
          {activeFilterChips}
        </PageHeader.Controls>
      </PageHeader.Root>
    )
  }

  return (
    <div className="mb-4 space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        {controls}
        {statusInHeading ? null : (
          <div className="min-w-0 flex-1 sm:max-w-xs">{searchControl}</div>
        )}
      </div>
      {activeFilterChips}
    </div>
  )
}

function FilterFields({
  current,
  statusOptions,
  projects,
  labels,
  members,
  groupOptions,
  onSelect,
}: {
  current: Record<FilterParam, string>
  statusOptions?: readonly StatusOption[]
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
      {statusOptions && statusOptions.length > 0 ? (
        <FilterField label="State">
          <NativeSelect
            value={current.status}
            onChange={(event) => onSelect('status', event.target.value)}
            className="w-full"
            aria-label="State"
          >
            {statusOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </NativeSelect>
        </FilterField>
      ) : null}

      <FilterField label="GitHub">
        <NativeSelect
          value={current.github}
          onChange={(event) => onSelect('github', event.target.value)}
          className="w-full"
          aria-label="GitHub"
        >
          <option value="">All work items</option>
          <option value="linked">Linked</option>
          <option value="not-linked">Not linked</option>
          <option value="open">Open</option>
          <option value="closed">Closed</option>
        </NativeSelect>
      </FilterField>

      <FilterField label="Project">
        <NativeSelect
          value={current.project}
          onChange={(event) => onSelect('project', event.target.value)}
          className="w-full"
          aria-label="Project"
        >
          <option value="">All projects</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </NativeSelect>
      </FilterField>

      <FilterField label="Priority">
        <NativeSelect
          value={current.priority}
          onChange={(event) => onSelect('priority', event.target.value)}
          className="w-full"
          aria-label="Priority"
        >
          <option value="">All priorities</option>
          <option value="urgent">Urgent</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
          <option value="none">None</option>
        </NativeSelect>
      </FilterField>

      <FilterField label="Assignee">
        <NativeSelect
          value={current.assignee}
          onChange={(event) => onSelect('assignee', event.target.value)}
          className="w-full"
          aria-label="Assignee"
        >
          <option value="">All assignees</option>
          {members.map((member) => (
            <option key={member.userId} value={member.userId}>
              {member.label}
            </option>
          ))}
        </NativeSelect>
      </FilterField>

      <FilterField label="Label">
        <NativeSelect
          value={current.label}
          onChange={(event) => onSelect('label', event.target.value)}
          className="w-full"
          aria-label="Label"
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
        </NativeSelect>
      </FilterField>

      <FilterField label="Order">
        <NativeSelect
          value={current.order}
          onChange={(event) => onSelect('order', event.target.value)}
          className="w-full"
          aria-label="Order"
        >
          <option value="">Default order</option>
          <option value="updated">Recently updated</option>
          <option value="created">Recently created</option>
          <option value="priority">Priority</option>
          <option value="manual">Manual</option>
        </NativeSelect>
      </FilterField>

      <FilterField label="Group">
        <NativeSelect
          value={current.group}
          onChange={(event) => onSelect('group', event.target.value)}
          className="w-full"
          aria-label="Group"
        >
          {groupOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </NativeSelect>
      </FilterField>
    </div>
  )
}
