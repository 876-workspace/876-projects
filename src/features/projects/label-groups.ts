export type GroupableLabel = {
  id: string
  name: string
  parentId?: string | null
  isGroup?: boolean
}

export type LabelSections<T extends GroupableLabel> = {
  ungrouped: T[]
  groups: Array<{ group: T; children: T[] }>
}

/** Splits labels into top-level labels and group sections with their children. */
export function groupLabels<T extends GroupableLabel>(
  labels: readonly T[]
): LabelSections<T> {
  const groupIds = new Set(
    labels.filter((label) => label.isGroup).map((label) => label.id)
  )
  const groups = labels
    .filter((label) => label.isGroup)
    .map((group) => ({
      group,
      children: labels.filter((label) => label.parentId === group.id),
    }))
  const ungrouped = labels.filter(
    (label) =>
      !label.isGroup && !(label.parentId != null && groupIds.has(label.parentId))
  )
  return { ungrouped, groups }
}

/**
 * Next selection after toggling a label: a group is never applied, and
 * selecting a child replaces any other child of the same group.
 */
export function toggleLabelSelection(
  labels: readonly GroupableLabel[],
  selected: readonly string[],
  id: string
): string[] {
  const target = labels.find((label) => label.id === id)
  if (!target || target.isGroup) return [...selected]
  if (selected.includes(id)) return selected.filter((item) => item !== id)
  const siblings = new Set(
    target.parentId
      ? labels
          .filter((label) => label.parentId === target.parentId)
          .map((label) => label.id)
      : []
  )
  return [...selected.filter((item) => !siblings.has(item)), id]
}
