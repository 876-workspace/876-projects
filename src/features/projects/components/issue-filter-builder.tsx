'use client'

import { groupLabels } from '../label-groups.js'
import type { Label, Project } from '@876/projects/contracts'
import {
  ISSUE_FILTER_FIELDS,
  ISSUE_FILTER_FIELD_LABELS,
  ISSUE_FILTER_MAX_CONDITIONS,
  ISSUE_FILTER_OPERATOR_LABELS,
  ISSUE_FILTER_OPERATORS_BY_FIELD,
  ISSUE_PRIORITIES,
  countIssueFilterConditions,
  createIssueFilter,
  issueFilterSchema,
  type IssueFilter,
  type IssueFilterCondition,
  type IssueFilterField,
  type IssueFilterGroup,
  type IssueFilterOperator,
  type IssueFilterValue,
} from '@876/projects/contracts'
import { useState } from 'react'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'

type MemberOption = { userId: string; label: string }
type StateOption = { key: string; label: string }

type Props = {
  filter?: IssueFilter
  states: readonly StateOption[]
  projects: readonly Project[]
  labels: readonly Label[]
  members: readonly MemberOption[]
  onApply: (filter: IssueFilter | null) => void
}

const MULTI_OPERATORS = new Set<IssueFilterOperator>(['isAnyOf', 'isNoneOf'])
const EMPTY_OPERATORS = new Set<IssueFilterOperator>([
  'isEmpty',
  'isNotEmpty',
  'has',
  'none',
])
const BOOLEAN_FIELDS = new Set<IssueFilterField>([
  'blocked',
  'archived',
  'hasDevelopmentLink',
])
const DATE_FIELDS = new Set<IssueFilterField>([
  'dueDate',
  'createdAt',
  'updatedAt',
])
const FIELD_OPTIONS = ISSUE_FILTER_FIELDS.map((field) => ({
  value: field,
  label: ISSUE_FILTER_FIELD_LABELS[field],
}))

function cloneFilter(filter: IssueFilter | undefined): IssueFilter {
  return filter ? structuredClone(filter) : createIssueFilter()
}

function defaultValue(
  field: IssueFilterField,
  operator: IssueFilterOperator
): IssueFilterValue | undefined {
  if (EMPTY_OPERATORS.has(operator)) return undefined
  if (BOOLEAN_FIELDS.has(field)) return true
  if (MULTI_OPERATORS.has(operator)) return []
  if (operator === 'between') return []
  return undefined
}

function newCondition(field: IssueFilterField): IssueFilterCondition {
  const operators = ISSUE_FILTER_OPERATORS_BY_FIELD[field]
  const operator = operators.includes('is')
    ? 'is'
    : operators.includes('has')
      ? 'has'
      : operators[0]!
  return {
    kind: 'condition',
    field,
    operator,
    value: defaultValue(field, operator),
  }
}

function hasUsableValue(condition: IssueFilterCondition): boolean {
  if (EMPTY_OPERATORS.has(condition.operator)) return true
  const value = condition.value
  if (Array.isArray(value)) {
    if (condition.operator === 'between')
      return (
        value.length === 2 &&
        value.every((entry) => typeof entry === 'number')
      )
    return value.length > 0
  }
  if (typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value)
  return typeof value === 'string' && value.trim() !== ''
}

function sanitizeGroup(group: IssueFilterGroup): IssueFilterGroup {
  const children = group.children.flatMap(
    (child): IssueFilterGroup['children'] => {
      if (child.kind === 'condition')
        return hasUsableValue(child) ? [child] : []
      const nested = sanitizeGroup(child)
      return nested.children.length > 0 ? [nested] : []
    }
  )
  return { ...group, children }
}

function addCondition(
  filter: IssueFilter,
  location: 'root' | number,
  field: IssueFilterField
): IssueFilter {
  const root =
    location === 'root'
      ? {
          ...filter.root,
          children: [...filter.root.children, newCondition(field)],
        }
      : {
          ...filter.root,
          children: filter.root.children.map((child, index) =>
            index === location && child.kind === 'group'
              ? { ...child, children: [...child.children, newCondition(field)] }
              : child
          ),
        }
  return { ...filter, root }
}

function updateChild(
  filter: IssueFilter,
  location: 'root' | number,
  index: number,
  next: IssueFilterGroup | IssueFilterCondition
): IssueFilter {
  if (location === 'root')
    return {
      ...filter,
      root: {
        ...filter.root,
        children: filter.root.children.map((child, childIndex) =>
          childIndex === index ? next : child
        ),
      },
    }
  return {
    ...filter,
    root: {
      ...filter.root,
      children: filter.root.children.map((child, childIndex) =>
        childIndex === location && child.kind === 'group'
          ? {
              ...child,
              children: child.children.map((nested, nestedIndex) =>
                nestedIndex === index ? next : nested
              ),
            }
          : child
      ),
    },
  }
}

function removeChild(
  filter: IssueFilter,
  location: 'root' | number,
  index: number
): IssueFilter {
  if (location === 'root')
    return {
      ...filter,
      root: {
        ...filter.root,
        children: filter.root.children.filter(
          (_child, childIndex) => childIndex !== index
        ),
      },
    }
  return {
    ...filter,
    root: {
      ...filter.root,
      children: filter.root.children.map((child, childIndex) =>
        childIndex === location && child.kind === 'group'
          ? {
              ...child,
              children: child.children.filter(
                (_nested, nestedIndex) => nestedIndex !== index
              ),
            }
          : child
      ),
    },
  }
}

function setGroupOp(
  filter: IssueFilter,
  location: 'root' | number,
  op: IssueFilterGroup['op']
): IssueFilter {
  if (location === 'root')
    return { ...filter, root: { ...filter.root, op } }
  return {
    ...filter,
    root: {
      ...filter.root,
      children: filter.root.children.map((child, index) =>
        index === location && child.kind === 'group'
          ? { ...child, op }
          : child
      ),
    },
  }
}

function updateGroup(
  filter: IssueFilter,
  location: number,
  update: (group: IssueFilterGroup) => IssueFilterGroup
): IssueFilter {
  return {
    ...filter,
    root: {
      ...filter.root,
      children: filter.root.children.map((child, index) =>
        index === location && child.kind === 'group'
          ? update(child)
          : child
      ),
    },
  }
}

export function IssueFilterBuilder({
  filter,
  states,
  projects,
  labels,
  members,
  onApply,
}: Props) {
  const [draft, setDraft] = useState<IssueFilter>(() => cloneFilter(filter))

  const clean = sanitizeGroup(draft.root)
  const cleanFilter = { ...draft, root: clean }
  const conditionCount = countIssueFilterConditions(cleanFilter)
  const valid = issueFilterSchema.safeParse(cleanFilter).success
  const full = conditionCount >= ISSUE_FILTER_MAX_CONDITIONS

  return (
    <div className="grid gap-3" data-slot="issue-filter-builder">
      <div className="flex items-center justify-between">
        <p className="text-fg-muted text-caption font-medium">Conditions</p>
        <GroupOpToggle
          op={draft.root.op}
          label="Root group"
          onChange={(op) => setDraft(setGroupOp(draft, 'root', op))}
        />
      </div>

      <GroupChildren
        filter={draft}
        group={draft.root}
        location="root"
        states={states}
        projects={projects}
        labels={labels}
        members={members}
        onChange={setDraft}
      />

      <div className="flex flex-wrap items-center gap-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">Add condition</span>
          <ProjectsNativeSelect
            aria-label="Add condition"
            value=""
            disabled={full}
            onChange={(event) => {
              const field = event.target.value as IssueFilterField
              if (field) setDraft(addCondition(draft, 'root', field))
            }}
            className="w-full"
          >
            <option value="">Add condition…</option>
            {FIELD_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </ProjectsNativeSelect>
        </label>
        <ProjectsButton
          type="button"
          size="sm"
          variant="secondary"
          onClick={() =>
            setDraft({
              ...draft,
              root: {
                ...draft.root,
                children: [
                  ...draft.root.children,
                  { kind: 'group', op: 'and', children: [] },
                ],
              },
            })
          }
        >
          Add group
        </ProjectsButton>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <ProjectsButton
          type="button"
          size="sm"
          disabled={!valid || (conditionCount === 0 && !filter)}
          onClick={() => onApply(conditionCount === 0 ? null : cleanFilter)}
        >
          Apply
        </ProjectsButton>
        <ProjectsButton
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            setDraft(createIssueFilter())
            onApply(null)
          }}
        >
          Clear
        </ProjectsButton>
        <span className="text-fg-subtle text-caption">
          {conditionCount}/{ISSUE_FILTER_MAX_CONDITIONS} conditions
        </span>
      </div>
    </div>
  )
}

function GroupChildren({
  filter,
  group,
  location,
  states,
  projects,
  labels,
  members,
  onChange,
}: {
  filter: IssueFilter
  group: IssueFilterGroup
  location: 'root' | number
  states: readonly StateOption[]
  projects: readonly Project[]
  labels: readonly Label[]
  members: readonly MemberOption[]
  onChange: (filter: IssueFilter) => void
}) {
  return (
    <div className="grid gap-2">
      {group.children.length === 0 ? (
        <p className="text-fg-subtle text-caption">No conditions yet.</p>
      ) : null}
      {group.children.map((child, index) =>
        child.kind === 'group' ? (
          <div
            key={`group-${index}`}
            className="border-line bg-surface-2/60 rounded-[10px] border p-2.5"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <GroupOpToggle
                op={child.op}
                label={`Group ${index + 1}`}
                onChange={(op) => onChange(setGroupOp(filter, index, op))}
              />
              <button
                type="button"
                className="text-fg-muted hover:text-fg text-caption"
                aria-label={`Remove group ${index + 1}`}
                onClick={() =>
                  onChange(
                    location === 'root'
                      ? {
                          ...filter,
                          root: {
                            ...filter.root,
                            children: filter.root.children.filter(
                              (_entry, entryIndex) => entryIndex !== index
                            ),
                          },
                        }
                      : updateGroup(filter, location, (nested) => ({
                          ...nested,
                          children: nested.children.filter(
                            (_entry, entryIndex) => entryIndex !== index
                          ),
                        }))
                  )
                }
              >
                Remove group
              </button>
            </div>
            <div className="grid gap-2">
              {child.children.length === 0 ? (
                <p className="text-fg-subtle text-caption">
                  Add a condition to this group.
                </p>
              ) : null}
              {child.children.map((nested, nestedIndex) =>
                nested.kind === 'condition' ? (
                  <ConditionRow
                    key={`condition-${nestedIndex}`}
                    condition={nested}
                    states={states}
                    projects={projects}
                    labels={labels}
                    members={members}
                    onChange={(next) =>
                      onChange(updateChild(filter, location, index, {
                        ...child,
                        children: child.children.map((entry, entryIndex) =>
                          entryIndex === nestedIndex ? next : entry
                        ),
                      }))
                    }
                    onRemove={() =>
                      onChange(updateChild(filter, location, index, {
                        ...child,
                        children: child.children.filter(
                          (_entry, entryIndex) => entryIndex !== nestedIndex
                        ),
                      }))
                    }
                  />
                ) : null
              )}
              <label>
                <span className="sr-only">
                  Add condition in group {index + 1}
                </span>
                <ProjectsNativeSelect
                  aria-label={`Add condition in group ${index + 1}`}
                  value=""
                  onChange={(event) => {
                    const field = event.target.value as IssueFilterField
                    if (field)
                      onChange(
                        updateGroup(filter, index, (nested) => ({
                          ...nested,
                          children: [
                            ...nested.children,
                            newCondition(field),
                          ],
                        }))
                      )
                  }}
                  className="w-full"
                >
                  <option value="">Add condition…</option>
                  {FIELD_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </ProjectsNativeSelect>
              </label>
            </div>
          </div>
        ) : (
          <ConditionRow
            key={`condition-${index}`}
            condition={child}
            states={states}
            projects={projects}
            labels={labels}
            members={members}
            onChange={(next) => onChange(updateChild(filter, location, index, next))}
            onRemove={() => onChange(removeChild(filter, location, index))}
          />
        )
      )}
    </div>
  )
}

function GroupOpToggle({
  op,
  label,
  onChange,
}: {
  op: IssueFilterGroup['op']
  label: string
  onChange: (op: IssueFilterGroup['op']) => void
}) {
  return (
    <div
      role="group"
      aria-label={`${label} match`}
      className="border-line inline-flex overflow-hidden rounded-[7px] border"
    >
      {(['and', 'or'] as const).map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={op === value}
          onClick={() => onChange(value)}
          className={`px-2 py-1 text-[11px] font-medium uppercase ${
            op === value ? 'bg-primary text-primary-fg' : 'text-fg-muted'
          }`}
        >
          {value}
        </button>
      ))}
    </div>
  )
}

function ConditionRow({
  condition,
  states,
  projects,
  labels,
  members,
  onChange,
  onRemove,
}: {
  condition: IssueFilterCondition
  states: readonly StateOption[]
  projects: readonly Project[]
  labels: readonly Label[]
  members: readonly MemberOption[]
  onChange: (condition: IssueFilterCondition) => void
  onRemove: () => void
}) {
  const operators = ISSUE_FILTER_OPERATORS_BY_FIELD[condition.field]
  return (
    <div className="grid gap-1.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)_auto] sm:items-center">
      <span className="text-fg text-caption font-medium">
        {ISSUE_FILTER_FIELD_LABELS[condition.field]}
      </span>
      <ProjectsNativeSelect
        aria-label={`Operator for ${ISSUE_FILTER_FIELD_LABELS[condition.field]}`}
        value={condition.operator}
        onChange={(event) => {
          const operator = event.target.value as IssueFilterOperator
          onChange({
            ...condition,
            operator,
            value: defaultValue(condition.field, operator),
          })
        }}
        className="w-full"
      >
        {operators.map((operator) => (
          <option key={operator} value={operator}>
            {ISSUE_FILTER_OPERATOR_LABELS[operator]}
          </option>
        ))}
      </ProjectsNativeSelect>
      <ConditionValue
        condition={condition}
        states={states}
        projects={projects}
        labels={labels}
        members={members}
        onChange={(value) => onChange({ ...condition, value })}
      />
      <button
        type="button"
        aria-label={`Remove ${ISSUE_FILTER_FIELD_LABELS[condition.field]} condition`}
        onClick={onRemove}
        className="text-fg-muted hover:text-fg justify-self-start px-1 text-sm"
      >
        ×
      </button>
    </div>
  )
}

function ConditionValue({
  condition,
  states,
  projects,
  labels,
  members,
  onChange,
}: {
  condition: IssueFilterCondition
  states: readonly StateOption[]
  projects: readonly Project[]
  labels: readonly Label[]
  members: readonly MemberOption[]
  onChange: (value: IssueFilterValue | undefined) => void
}) {
  const { field, operator, value } = condition
  if (EMPTY_OPERATORS.has(operator)) return <span aria-hidden="true" />

  if (BOOLEAN_FIELDS.has(field))
    return (
      <ProjectsNativeSelect
        aria-label={`Value for ${ISSUE_FILTER_FIELD_LABELS[field]}`}
        value={value === false ? 'false' : 'true'}
        onChange={(event) => onChange(event.target.value === 'true')}
        className="w-full"
      >
        <option value="true">Yes</option>
        <option value="false">No</option>
      </ProjectsNativeSelect>
    )

  if (DATE_FIELDS.has(field)) {
    if (operator === 'between') {
      const values = Array.isArray(value) ? value : []
      const first = typeof values[0] === 'number' ? values[0] : undefined
      const second = typeof values[1] === 'number' ? values[1] : undefined
      return (
        <div className="flex min-w-0 items-center gap-1">
          <DateInput
            label={`From ${ISSUE_FILTER_FIELD_LABELS[field]}`}
            value={first}
            onChange={(next) =>
              onChange(
                next !== undefined && second !== undefined
                  ? [next, second]
                  : []
              )
            }
          />
          <DateInput
            label={`To ${ISSUE_FILTER_FIELD_LABELS[field]}`}
            value={second}
            onChange={(next) =>
              onChange(
                first !== undefined && next !== undefined
                  ? [first, next]
                  : []
              )
            }
          />
        </div>
      )
    }
    return (
      <DateInput
        label={`Value for ${ISSUE_FILTER_FIELD_LABELS[field]}`}
        value={typeof value === 'number' ? value : undefined}
        onChange={onChange}
      />
    )
  }

  if (field === 'estimate') {
    if (operator === 'between') {
      const values = Array.isArray(value) ? value : []
      const first = typeof values[0] === 'number' ? values[0] : undefined
      const second = typeof values[1] === 'number' ? values[1] : undefined
      return (
        <div className="flex min-w-0 items-center gap-1">
          <NumberInput
            label="Minimum estimate"
            value={first}
            onChange={(next) =>
              onChange(
                next !== undefined && second !== undefined
                  ? [next, second]
                  : []
              )
            }
          />
          <NumberInput
            label="Maximum estimate"
            value={second}
            onChange={(next) =>
              onChange(
                first !== undefined && next !== undefined
                  ? [first, next]
                  : []
              )
            }
          />
        </div>
      )
    }
    return (
      <NumberInput
        label="Value for estimate"
        value={typeof value === 'number' ? value : undefined}
        onChange={onChange}
      />
    )
  }

  const multiple = MULTI_OPERATORS.has(operator)
  if (multiple) {
    const selected = Array.isArray(value)
      ? value.filter((entry): entry is string => typeof entry === 'string')
      : []
    const options = optionsFor(field, states, projects, labels, members)
    if (!options)
      return (
        <ProjectsInput
          aria-label={`Values for ${ISSUE_FILTER_FIELD_LABELS[field]}`}
          placeholder="Comma-separated IDs"
          value={selected.join(',')}
          onChange={(event) =>
            onChange(
              event.target.value
                .split(',')
                .map((entry) => entry.trim())
                .filter(Boolean)
            )
          }
          className="w-full"
        />
      )
    return (
      <select
        multiple
        aria-label={`Values for ${ISSUE_FILTER_FIELD_LABELS[field]}`}
        value={selected}
        onChange={(event) =>
          onChange(
            Array.from(event.target.selectedOptions, (option) => option.value)
          )
        }
        className="border-line bg-surface text-fg min-h-8 w-full rounded-[8px] border px-1.5 py-1 text-xs"
      >
        <FilterOptions options={options} />
      </select>
    )
  }

  const options = optionsFor(field, states, projects, labels, members)
  if (options)
    return (
      <ProjectsNativeSelect
        aria-label={`Value for ${ISSUE_FILTER_FIELD_LABELS[field]}`}
        value={typeof value === 'string' ? value : ''}
        onChange={(event) => onChange(event.target.value || undefined)}
        className="w-full"
      >
        <option value="">Choose…</option>
        <FilterOptions options={options} />
      </ProjectsNativeSelect>
    )

  return (
    <ProjectsInput
      aria-label={`Value for ${ISSUE_FILTER_FIELD_LABELS[field]}`}
      placeholder="ID or key"
      value={typeof value === 'string' ? value : ''}
      onChange={(event) => onChange(event.target.value || undefined)}
      className="w-full"
    />
  )
}

type FilterOption = { value: string; label: string; group?: string }

/** Renders options, wrapping label-group options in an optgroup. */
function FilterOptions({ options }: { options: readonly FilterOption[] }) {
  const groups = [...new Set(options.flatMap((o) => (o.group ? [o.group] : [])))]
  const render = (option: FilterOption) => (
    <option key={option.value} value={option.value}>
      {option.label}
    </option>
  )
  return (
    <>
      {options.filter((option) => !option.group).map(render)}
      {groups.map((group) => (
        <optgroup key={group} label={group}>
          {options.filter((option) => option.group === group).map(render)}
        </optgroup>
      ))}
    </>
  )
}

function optionsFor(
  field: IssueFilterField,
  states: readonly StateOption[],
  projects: readonly Project[],
  labels: readonly Label[],
  members: readonly MemberOption[]
): FilterOption[] | null {
  switch (field) {
    case 'status':
      return states.map((state) => ({ value: state.key, label: state.label }))
    case 'priority':
      return ISSUE_PRIORITIES.map((priority) => ({
        value: priority,
        label: priority.charAt(0).toUpperCase() + priority.slice(1),
      }))
    case 'assignee':
    case 'creator':
      return members.map((member) => ({
        value: member.userId,
        label: member.label,
      }))
    case 'project':
      return projects.map((project) => ({
        value: project.id,
        label: project.name,
      }))
    case 'label': {
      const { ungrouped, groups } = groupLabels(labels)
      return [
        ...ungrouped.map((label) => ({ value: label.id, label: label.name })),
        ...groups.flatMap(({ group, children }) => [
          { value: group.id, label: `Any ${group.name}`, group: group.name },
          ...children.map((label) => ({
            value: label.id,
            label: label.name,
            group: group.name,
          })),
        ]),
      ]
    }
    default:
      return null
  }
}

function DateInput({
  label,
  value,
  onChange,
}: {
  label: string
  value: number | undefined
  onChange: (value: number | undefined) => void
}) {
  const date = value ? new Date(value * 1000).toISOString().slice(0, 10) : ''
  return (
    <input
      type="date"
      aria-label={label}
      value={date}
      onChange={(event) => {
        if (!event.target.value) {
          onChange(undefined)
          return
        }
        const parsed = Date.parse(`${event.target.value}T00:00:00Z`)
        onChange(Number.isFinite(parsed) ? Math.floor(parsed / 1000) : undefined)
      }}
      className="border-line bg-surface text-fg h-8 w-full min-w-0 rounded-[8px] border px-1.5 text-xs"
    />
  )
}

function NumberInput({
  label,
  value,
  onChange,
}: {
  label: string
  value: number | undefined
  onChange: (value: number | undefined) => void
}) {
  return (
    <input
      type="number"
      aria-label={label}
      value={value ?? ''}
      onChange={(event) =>
        onChange(
          event.target.value === '' ? undefined : Number(event.target.value)
        )
      }
      className="border-line bg-surface text-fg h-8 w-full min-w-0 rounded-[8px] border px-1.5 text-xs"
    />
  )
}
