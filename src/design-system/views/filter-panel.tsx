'use client'

import * as React from 'react'
import { operatorLabel } from '@/components/ui/views/filter-labels'
import {
  VIEW_FILTER_LIMITS,
  type ResourceViewField,
  type ViewCondition,
  type ViewConditionValue,
  type ViewGroup,
  type ViewGroupLogic,
  type ViewOperator,
} from '@876/projects/views'

import { Minus, Plus } from '@/components/ui/icons'
import { useSizeClass } from '@/design-system/adaptive/environment/use-size-class'
import { Overlay } from '@/design-system/adaptive/overlay/overlay'
import { resolvePresentation } from '@/design-system/adaptive/overlay/presentation'
import { cn } from '@/lib/utils'
import { Button } from '@/design-system/primitives/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/design-system/overlays/tooltip'
import {
  ROOT_ID,
  addConditionAfter,
  addConditionTo,
  addGroupTo,
  canAddGroup,
  countConditions,
  draftConditionAtPath,
  draftErrors,
  findParent,
  fromDraft,
  moveWithinGroup,
  removeNode,
  setLogic,
  toDraft,
  updateCondition,
  type DraftGroup,
  type DraftNode,
} from '@/components/ui/views/filter-panel-model'
import {
  createDefaultCondition,
  createDefaultValueForOperator,
  getAllowedOperators,
  groupFieldsByGroup,
  operatorNeedsValue,
} from '@/components/ui/views/filter-utils'
import { FilterValueInput } from './filter-value-input'
import { SinglePicker } from './option-picker'
import { useIsCompact } from '@/design-system/adaptive/environment/use-size-class'

export interface FilterPanelProps {
  open: boolean
  conditionOnly?: boolean
  fields: readonly ResourceViewField[]
  /** The filter the panel opens on. */
  filter: ViewGroup | undefined
  /**
   * A standard view's own conditions. They always run, so they are shown above
   * the rows and cannot be changed.
   */
  viewConditions?: { view: string; conditions: readonly string[] }
  focusRow?: number[]
  /** Runs the filter; saving it in a view happens in the list header. */
  onApply: (filter: ViewGroup | undefined) => void
  onCancel: () => void
}

const NO_ERRORS: ReadonlyMap<string, string> = new Map()

/**
 * The filter builder (D11): Apply writes the filter to the URL, Save keeps it
 * in a view, Cancel discards it. An inspector overlay (D04): a panel under the
 * page title, over the list, on wide screens; a sheet with two detents on
 * phones and tablets.
 */
export function FilterPanel(props: FilterPanelProps) {
  const sheet = resolvePresentation('inspector', useSizeClass()) === 'sheet'
  return (
    <Overlay
      id="views.filter"
      intent="inspector"
      open={props.open}
      onOpenChange={(next) => {
        if (!next) props.onCancel()
      }}
      title="Filter builder"
      description="Add conditions, then apply them."
      detents={[0.6, 1]}
      dockedHeader={false}
      // The builder sits under the list's title, over the list, not in the
      // DockHost's right column.
      dockedPlacement="inline"
      dockedClassName="bg-panel border-line mx-card mb-4 overflow-hidden rounded-lg border"
    >
      <FilterPanelBody {...props} phone={sheet} />
    </Overlay>
  )
}

function FilterPanelBody({
  conditionOnly = false,
  fields,
  filter,
  viewConditions,
  focusRow,
  onApply,
  onCancel,
  phone = false,
}: FilterPanelProps & { phone?: boolean }) {
  const filterable = React.useMemo(
    () => fields.filter((field) => field.filterable),
    [fields]
  )
  const fieldsById = React.useMemo(
    () => Object.fromEntries(fields.map((field) => [field.id, field])),
    [fields]
  )
  const [root, setRoot] = React.useState<DraftGroup>(() => {
    const draft = toDraft(filter)
    // Without a filter the panel opens on one empty row, ready to fill in.
    if (filter || !filterable[0]) return draft
    return addConditionTo(draft, ROOT_ID, filterable[0])
  })
  const [submitted, setSubmitted] = React.useState(false)
  const bodyRef = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    if (!focusRow) return
    let node: DraftNode = root
    for (const index of focusRow) {
      if (node.kind !== 'group' || !node.children[index]) return
      node = node.children[index]!
    }
    bodyRef.current
      ?.querySelector<HTMLElement>(
        `[data-row-id="${node.id}"] [data-slot="filter-handle"]`
      )
      ?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the first open moves focus
  }, [])

  const errors = React.useMemo(
    () => draftErrors(root, fieldsById),
    [root, fieldsById]
  )
  const shownErrors = submitted ? errors : NO_ERRORS
  const total = countConditions(root)
  const invalid = errors.size > 0
  const apply = () => {
    if (invalid) setSubmitted(true)
    else onApply(fromDraft(root))
  }
  const atLimit = total >= VIEW_FILTER_LIMITS.maxConditions
  const firstField = filterable[0]

  const [draggingId, setDraggingId] = React.useState<string | null>(null)
  const dragging = React.useMemo(
    () => ({ id: draggingId, set: setDraggingId }),
    [draggingId]
  )

  const focused = conditionOnly
    ? draftConditionAtPath(root, focusRow)
    : undefined
  const focusedField = focused ? fieldsById[focused.condition.field] : undefined
  if (
    focused &&
    focusedField &&
    operatorNeedsValue(focused.condition.operator)
  ) {
    return (
      <section
        aria-label={`Edit ${focusedField.label}`}
        className="flex flex-col gap-3 p-4"
      >
        <p className="font-medium">{focusedField.label}</p>
        <FilterValueInput
          field={focusedField}
          operator={focused.condition.operator}
          value={focused.condition.value}
          idPrefix={focused.id}
          onChange={(value) =>
            setRoot(
              updateCondition(root, focused.id, {
                field: focusedField.id,
                operator: focused.condition.operator,
                ...withValue(value),
              })
            )
          }
          onOperatorChange={(operator, value) =>
            setRoot(
              updateCondition(root, focused.id, {
                field: focusedField.id,
                operator,
                ...withValue(value),
              })
            )
          }
        />
        {shownErrors.get(focused.id) ? (
          <p role="alert" className="text-destructive text-xs">
            {shownErrors.get(focused.id)}
          </p>
        ) : null}
        <div className="flex gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" size="sm" onClick={apply}>
            Apply
          </Button>
        </div>
      </section>
    )
  }

  return (
    <div
      ref={bodyRef}
      className={cn('flex min-h-0 flex-1 flex-col', phone && 'h-full')}
    >
      {viewConditions ? (
        <section
          aria-label={`${viewConditions.view} conditions`}
          className="text-small px-4 pt-3"
        >
          <p className="text-fg-muted">{viewConditions.view} always filters:</p>
          <ul>
            {viewConditions.conditions.map((condition) => (
              <li key={condition}>{condition}</li>
            ))}
          </ul>
        </section>
      ) : null}
      <div
        className={cn(
          'bg-filled m-3 flex min-h-0 flex-col gap-2 rounded-md p-3',
          phone && 'flex-1 overflow-y-auto'
        )}
      >
        <GroupRows
          group={root}
          depth={1}
          root={root}
          fields={filterable}
          fieldsById={fieldsById}
          errors={shownErrors}
          atLimit={atLimit}
          dragging={dragging}
          onChange={setRoot}
        />
        {atLimit ? (
          <p className="text-fg-muted text-xs">
            Up to {VIEW_FILTER_LIMITS.maxConditions} conditions.
          </p>
        ) : null}
      </div>

      <div
        className={cn(
          'border-line flex flex-wrap items-center gap-2 border-t px-4 py-3',
          phone && 'bg-panel pb-[max(0.75rem,env(safe-area-inset-bottom))]'
        )}
      >
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="max-md:h-11"
          disabled={!firstField || !canAddGroup(root, ROOT_ID)}
          onClick={() =>
            firstField && setRoot(addGroupTo(root, ROOT_ID, firstField))
          }
        >
          <Plus aria-hidden="true" className="size-4" />
          Add group
        </Button>
        <div className="ml-auto flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="max-md:h-11"
            onClick={onCancel}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            className="max-md:h-11 max-md:px-5"
            onClick={apply}
          >
            Apply
          </Button>
        </div>
      </div>
    </div>
  )
}

function IconButton({
  label,
  onClick,
  pressed,
  disabled,
  children,
}: {
  label: string
  onClick: () => void
  pressed?: boolean
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            aria-pressed={pressed}
            disabled={disabled}
            onClick={onClick}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

function GroupRows({
  group,
  depth,
  root,
  fields,
  fieldsById,
  errors,
  atLimit,
  dragging,
  onChange,
}: {
  group: DraftGroup
  depth: number
  root: DraftGroup
  fields: readonly ResourceViewField[]
  fieldsById: Readonly<Record<string, ResourceViewField>>
  errors: ReadonlyMap<string, string>
  atLimit: boolean
  dragging: { id: string | null; set: (id: string | null) => void }
  onChange: (next: DraftGroup) => void
}) {
  return (
    <div
      data-filter-group-depth={depth}
      className={cn(
        'flex min-w-0 flex-col gap-2',
        depth > 1 && 'border-line bg-panel ml-6 rounded-md border p-2'
      )}
    >
      {group.children.map((node, index) => (
        <FilterRow
          key={node.id}
          node={node}
          index={index}
          logic={group.logic}
          groupId={group.id}
          depth={depth}
          root={root}
          fields={fields}
          fieldsById={fieldsById}
          errors={errors}
          atLimit={atLimit}
          dragging={dragging}
          onChange={onChange}
        />
      ))}
      {group.children.length === 0 && fields[0] ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => onChange(addConditionTo(root, group.id, fields[0]!))}
        >
          <Plus aria-hidden="true" className="size-4" />
          Add condition
        </Button>
      ) : null}
      {depth > 1 && canAddGroup(root, group.id) && fields[0] ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => onChange(addGroupTo(root, group.id, fields[0]!))}
        >
          <Plus aria-hidden="true" className="size-4" />
          Add group
        </Button>
      ) : null}
    </div>
  )
}

function FilterRow({
  node,
  index,
  logic,
  groupId,
  depth,
  root,
  fields,
  fieldsById,
  errors,
  atLimit,
  dragging,
  onChange,
}: {
  node: DraftNode
  index: number
  logic: ViewGroupLogic
  groupId: string
  depth: number
  root: DraftGroup
  fields: readonly ResourceViewField[]
  fieldsById: Readonly<Record<string, ResourceViewField>>
  errors: ReadonlyMap<string, string>
  atLimit: boolean
  dragging: { id: string | null; set: (id: string | null) => void }
  onChange: (next: DraftGroup) => void
}) {
  const compact = useIsCompact()
  const connector =
    index > 0 ? (
      <button
        type="button"
        aria-label={`Match ${logic === 'and' ? 'all (AND)' : 'any (OR)'}; switch for this group`}
        onClick={() =>
          onChange(setLogic(root, groupId, logic === 'and' ? 'or' : 'and'))
        }
        className="text-fg-muted hover:text-fg w-11 shrink-0 rounded-sm text-left text-xs font-semibold tracking-wide uppercase focus-visible:outline-2 focus-visible:outline-(--console-focus) max-md:w-auto"
      >
        {logic === 'and' ? 'AND' : 'OR'}
      </button>
    ) : compact ? null : (
      <span aria-hidden="true" className="w-11 shrink-0" />
    )

  const dragProps = {
    onDragOver: (event: React.DragEvent) => {
      if (dragging.id && dragging.id !== node.id) event.preventDefault()
    },
    onDrop: (event: React.DragEvent) => {
      event.preventDefault()
      const from = dragging.id
      dragging.set(null)
      if (!from || from === node.id) return
      const source = findParent(root, from)
      const target = findParent(root, node.id)
      if (!source || !target || source.parent.id !== target.parent.id) return
      onChange(moveWithinGroup(root, from, target.index))
    },
  }

  const handle = (
    <button
      type="button"
      draggable
      aria-label="Move row"
      onDragStart={(event) => {
        dragging.set(node.id)
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', node.id)
      }}
      onDragEnd={() => {
        dragging.set(null)
      }}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
        event.preventDefault()
        onChange(
          moveWithinGroup(
            root,
            node.id,
            index + (event.key === 'ArrowUp' ? -1 : 1)
          )
        )
        const id = node.id
        requestAnimationFrame(() =>
          document
            .querySelector<HTMLButtonElement>(
              `[data-row-id="${id}"] [data-slot="filter-handle"]`
            )
            ?.focus()
        )
      }}
      data-slot="filter-handle"
      className="text-fg-muted hover:text-fg flex size-8 shrink-0 cursor-grab items-center justify-center rounded-sm focus-visible:outline-2 focus-visible:outline-(--console-focus)"
    >
      <GripIcon />
    </button>
  )

  if (node.kind === 'group') {
    return (
      <div
        data-row-id={node.id}
        className="flex items-start gap-2"
        {...dragProps}
      >
        {handle}
        {connector}
        <div className="min-w-0 flex-1">
          <GroupRows
            group={node}
            depth={depth + 1}
            root={root}
            fields={fields}
            fieldsById={fieldsById}
            errors={errors}
            atLimit={atLimit}
            dragging={dragging}
            onChange={onChange}
          />
        </div>
        <IconButton
          label="Remove group"
          onClick={() => onChange(removeNode(root, node.id))}
        >
          <Minus aria-hidden="true" className="size-4" />
        </IconButton>
      </div>
    )
  }

  const { condition } = node
  const field = fieldsById[condition.field]
  const operators = field ? getAllowedOperators(field) : [condition.operator]
  const error = errors.get(node.id)
  const set = (next: ViewCondition) =>
    onChange(updateCondition(root, node.id, next))

  return (
    <div data-row-id={node.id} className="flex flex-col gap-1" {...dragProps}>
      <div className="flex items-start gap-2 max-md:flex-wrap">
        {handle}
        {connector}
        <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,12rem)_minmax(0,11rem)_minmax(0,1fr)] gap-2 max-md:grid-cols-1">
          <SinglePicker
            label="Field"
            value={condition.field}
            options={groupFieldsByGroup(fields).flatMap((grp) =>
              grp.fields.map((item) => ({
                value: item.id,
                label: item.label,
                group: grp.group,
              }))
            )}
            onChange={(id) => {
              const next = fieldsById[id]
              if (next) set(createDefaultCondition(next))
            }}
            className="w-full"
          />
          <SinglePicker
            label="Operator"
            value={condition.operator}
            options={operators.map((operator) => ({
              value: operator,
              label: operatorLabel(
                operator,
                Array.isArray(condition.value) ? condition.value.length : 1
              ),
            }))}
            onChange={(operator) => {
              if (!field) return
              const next = operator as ViewOperator
              set({
                field: field.id,
                operator: next,
                ...(operatorNeedsValue(next)
                  ? withValue(createDefaultValueForOperator(field, next))
                  : {}),
              })
            }}
            className="w-full"
          />
          <div className="flex min-w-0 items-center">
            {field && operatorNeedsValue(condition.operator) ? (
              <FilterValueInput
                field={field}
                operator={condition.operator}
                value={condition.value}
                idPrefix={node.id}
                onChange={(value) =>
                  set({
                    field: condition.field,
                    operator: condition.operator,
                    ...withValue(value),
                  })
                }
                onOperatorChange={(operator, value) =>
                  set({ field: condition.field, operator, ...withValue(value) })
                }
              />
            ) : null}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <IconButton
            label="Remove row"
            onClick={() => onChange(removeNode(root, node.id))}
          >
            <Minus aria-hidden="true" className="size-4" />
          </IconButton>
          <IconButton
            label="Add row below"
            disabled={atLimit || !fields[0]}
            onClick={() =>
              fields[0] && onChange(addConditionAfter(root, node.id, fields[0]))
            }
          >
            <Plus aria-hidden="true" className="size-4" />
          </IconButton>
        </div>
      </div>
      {error ? (
        <p
          role="alert"
          className="text-pink-fg pl-[5.5rem] text-xs max-md:pl-10"
        >
          {error}
        </p>
      ) : null}
    </div>
  )
}

function withValue(value: ViewConditionValue | undefined) {
  return value === undefined ? {} : { value }
}

function GripIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 fill-current">
      {[4, 8, 12].flatMap((y) =>
        [6, 10].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1" />)
      )}
    </svg>
  )
}
