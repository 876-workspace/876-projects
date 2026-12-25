import {
  VIEW_FILTER_LIMITS,
  isViewGroup,
  validateConditionValueForFieldType,
  type ResourceViewField,
  type ViewCondition,
  type ViewFilterNode,
  type ViewGroup,
  type ViewGroupLogic,
} from '@876/projects/views'

import { createDefaultCondition, getAllowedOperators } from './filter-utils'

/** A filter row with a stable id, so rows keep their state while they move. */
export type DraftNode =
  | {
      id: string
      kind: 'condition'
      condition: ViewCondition
      /** A row the panel added and nobody has changed. It does not run. */
      untouched?: boolean
    }
  | { id: string; kind: 'group'; logic: ViewGroupLogic; children: DraftNode[] }

export type DraftGroup = Extract<DraftNode, { kind: 'group' }>

export const ROOT_ID = 'root'

let nextId = 0
export function newNodeId(): string {
  nextId += 1
  return `row-${nextId}`
}

/** Builds the draft tree from an applied filter. An empty filter has no rows. */
export function toDraft(filter: ViewGroup | undefined): DraftGroup {
  const build = (group: ViewGroup, id: string): DraftGroup => ({
    id,
    kind: 'group',
    logic: group.logic,
    children: group.conditions.map((node) =>
      isViewGroup(node)
        ? build(node, newNodeId())
        : { id: newNodeId(), kind: 'condition', condition: node }
    ),
  })
  return build(filter ?? { logic: 'and', conditions: [] }, ROOT_ID)
}

/** A row holding a field's defaults, which the person has not chosen yet. */
export function newRow(field: ResourceViewField): DraftNode {
  const condition = createDefaultCondition(field)
  return {
    id: newNodeId(),
    kind: 'condition',
    // A list of choices starts with none picked, so the row reads as empty.
    condition:
      field.type === 'enum' && condition.value !== undefined
        ? { ...condition, value: [] }
        : condition,
    untouched: true,
  }
}

/**
 * The filter tree for a draft, without untouched rows or empty groups;
 * undefined when nothing is left.
 */
export function fromDraft(root: DraftGroup): ViewGroup | undefined {
  const build = (group: DraftGroup): ViewGroup => ({
    logic: group.logic,
    conditions: group.children.flatMap<ViewFilterNode>((node) => {
      if (node.kind === 'condition')
        return node.untouched ? [] : [node.condition]
      const nested = build(node)
      return nested.conditions.length > 0 ? [nested] : []
    }),
  })
  const tree = build(root)
  return tree.conditions.length > 0 ? tree : undefined
}

/** Resolve a chip's nested condition without changing siblings or group logic. */
export function draftConditionAtPath(
  root: DraftGroup,
  path?: readonly number[]
) {
  if (!path?.length) return undefined
  let node: DraftNode | undefined = root
  for (const index of path) {
    if (node?.kind !== 'group') return undefined
    node = node.children[index]
  }
  return node?.kind === 'condition' ? node : undefined
}

export function countConditions(group: DraftGroup): number {
  return group.children.reduce(
    (sum, node) =>
      sum + (node.kind === 'condition' ? 1 : countConditions(node)),
    0
  )
}

/** Why a row cannot run yet, or null when it is valid. */
export function rowError(
  condition: ViewCondition,
  field: ResourceViewField | undefined
): string | null {
  if (!field || !field.filterable) return 'Choose a field.'
  if (!getAllowedOperators(field).includes(condition.operator))
    return 'Choose an operator.'
  const check = validateConditionValueForFieldType(
    field.id,
    field.type,
    condition.operator,
    condition.value,
    field.options
  )
  return check.valid ? null : 'Enter a value.'
}

/** Row ids with an error, mapped to its message. */
export function draftErrors(
  root: DraftGroup,
  fieldsById: Readonly<Record<string, ResourceViewField>>
): Map<string, string> {
  const errors = new Map<string, string>()
  const visit = (group: DraftGroup) => {
    for (const node of group.children) {
      if (node.kind === 'group') visit(node)
      else if (!node.untouched) {
        const message = rowError(
          node.condition,
          fieldsById[node.condition.field]
        )
        if (message) errors.set(node.id, message)
      }
    }
  }
  visit(root)
  return errors
}

function mapGroup(
  group: DraftGroup,
  id: string,
  update: (group: DraftGroup) => DraftGroup
): DraftGroup {
  if (group.id === id) return update(group)
  return {
    ...group,
    children: group.children.map((child) =>
      child.kind === 'group' ? mapGroup(child, id, update) : child
    ),
  }
}

export function findParent(
  group: DraftGroup,
  id: string
): { parent: DraftGroup; index: number } | null {
  const index = group.children.findIndex((child) => child.id === id)
  if (index >= 0) return { parent: group, index }
  for (const child of group.children) {
    if (child.kind !== 'group') continue
    const found = findParent(child, id)
    if (found) return found
  }
  return null
}

export function setLogic(
  root: DraftGroup,
  groupId: string,
  logic: ViewGroupLogic
): DraftGroup {
  return mapGroup(root, groupId, (group) => ({ ...group, logic }))
}

export function updateCondition(
  root: DraftGroup,
  id: string,
  condition: ViewCondition
): DraftGroup {
  const found = findParent(root, id)
  if (!found) return root
  return mapGroup(root, found.parent.id, (group) => ({
    ...group,
    children: group.children.map((child) =>
      child.id === id && child.kind === 'condition'
        ? { id, kind: 'condition', condition }
        : child
    ),
  }))
}

/** Adds a row after `afterId` in its group, or at the end of group `groupId`. */
export function addConditionAfter(
  root: DraftGroup,
  afterId: string,
  field: ResourceViewField
): DraftGroup {
  if (countConditions(root) >= VIEW_FILTER_LIMITS.maxConditions) return root
  const found = findParent(root, afterId)
  if (!found) return root
  const row = newRow(field)
  return mapGroup(root, found.parent.id, (group) => ({
    ...group,
    children: [
      ...group.children.slice(0, found.index + 1),
      row,
      ...group.children.slice(found.index + 1),
    ],
  }))
}

export function addConditionTo(
  root: DraftGroup,
  groupId: string,
  field: ResourceViewField
): DraftGroup {
  if (countConditions(root) >= VIEW_FILTER_LIMITS.maxConditions) return root
  const row = newRow(field)
  return mapGroup(root, groupId, (group) => ({
    ...group,
    children: [...group.children, row],
  }))
}

/** Depth of group `groupId`: the root is 1. */
export function groupDepth(root: DraftGroup, groupId: string): number {
  if (root.id === groupId) return 1
  for (const child of root.children) {
    if (child.kind !== 'group') continue
    const depth = groupDepth(child, groupId)
    if (depth > 0) return depth + 1
  }
  return 0
}

export function canAddGroup(root: DraftGroup, groupId: string): boolean {
  return (
    groupDepth(root, groupId) > 0 &&
    groupDepth(root, groupId) < VIEW_FILTER_LIMITS.maxDepth &&
    countConditions(root) < VIEW_FILTER_LIMITS.maxConditions
  )
}

/** Nests a new group, holding one row, at the end of group `groupId`. */
export function addGroupTo(
  root: DraftGroup,
  groupId: string,
  field: ResourceViewField
): DraftGroup {
  if (!canAddGroup(root, groupId)) return root
  const nested: DraftGroup = {
    id: newNodeId(),
    kind: 'group',
    logic: 'or',
    children: [newRow(field)],
  }
  return mapGroup(root, groupId, (group) => ({
    ...group,
    logic: group.logic,
    children: [...group.children, nested],
  }))
}

export function removeNode(root: DraftGroup, id: string): DraftGroup {
  const found = findParent(root, id)
  if (!found) return root
  const next = mapGroup(root, found.parent.id, (group) => ({
    ...group,
    children: group.children.filter((child) => child.id !== id),
  }))
  return dropEmptyGroups(next)
}

function dropEmptyGroups(group: DraftGroup): DraftGroup {
  return {
    ...group,
    children: group.children.flatMap<DraftNode>((child) => {
      if (child.kind === 'condition') return [child]
      const cleaned = dropEmptyGroups(child)
      return cleaned.children.length > 0 ? [cleaned] : []
    }),
  }
}

/** Moves a row to `toIndex` inside its own group. Rows do not change groups. */
export function moveWithinGroup(
  root: DraftGroup,
  id: string,
  toIndex: number
): DraftGroup {
  const found = findParent(root, id)
  if (!found) return root
  const { parent, index } = found
  const clamped = Math.max(0, Math.min(parent.children.length - 1, toIndex))
  if (clamped === index) return root
  return mapGroup(root, parent.id, (group) => {
    const children = [...group.children]
    const [moved] = children.splice(index, 1)
    children.splice(clamped, 0, moved!)
    return { ...group, children }
  })
}
