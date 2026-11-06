'use client'

import { groupLabels, type GroupableLabel } from '../label-groups.js'

export type LabelGroupPickerProps = {
  labels: readonly (GroupableLabel & { color?: string | null })[]
  selectedIds: readonly string[]
  onToggle: (id: string) => void
  disabled?: boolean
}

/**
 * Label checklist: groups render as sections, and only one label of a group
 * can be selected. Groups themselves cannot be applied.
 */
export function LabelGroupPicker({
  labels,
  selectedIds,
  onToggle,
  disabled = false,
}: LabelGroupPickerProps) {
  const { ungrouped, groups } = groupLabels(labels)
  const row = (label: (typeof labels)[number]) => (
    <li key={label.id}>
      <label className="text-fg-body hover:bg-hover text-small flex cursor-pointer items-center gap-2 rounded-sm px-1 py-1.5">
        <input
          type="checkbox"
          checked={selectedIds.includes(label.id)}
          disabled={disabled}
          onChange={() => onToggle(label.id)}
          className="accent-primary size-3.5"
        />
        {label.color ? (
          <span
            aria-hidden="true"
            className="size-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: label.color }}
          />
        ) : null}
        <span className="truncate">{label.name}</span>
      </label>
    </li>
  )
  return (
    <div className="flex flex-col gap-2">
      {ungrouped.length ? (
        <ul className="flex flex-col gap-0.5">{ungrouped.map(row)}</ul>
      ) : null}
      {groups
        .filter(({ children }) => children.length > 0)
        .map(({ group, children }) => (
          <fieldset key={group.id} className="flex flex-col gap-0.5">
            <legend className="text-fg-muted text-caption px-1">
              {group.name} (choose one)
            </legend>
            <ul className="flex flex-col gap-0.5">{children.map(row)}</ul>
          </fieldset>
        ))}
    </div>
  )
}
