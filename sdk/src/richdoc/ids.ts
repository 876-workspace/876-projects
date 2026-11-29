import { z } from 'zod'

import { uuidv7Hex } from '../shared/core/lib/id/index.js'

import type { RichDoc, RichDocBlock } from './schema.js'

/**
 * Block and nested-item IDs share one namespace per document. The charset
 * accepts editor-native IDs so adapters can round-trip foreign state, while
 * 876-minted IDs always use the `blk_` prefix below.
 */
export const richDocBlockIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/, {
    message:
      'IDs start with a letter or digit and use letters, digits, hyphen and underscore.',
  })

export function isRichDocBlockId(value: unknown): value is string {
  return richDocBlockIdSchema.safeParse(value).success
}

export function createRichDocBlockId(): string {
  return `blk_${uuidv7Hex()}`
}

export interface RichDocIdOccurrence {
  id: string
  path: (string | number)[]
}

export interface RichDocDuplicateId {
  id: string
  paths: (string | number)[][]
}

/** Structural view shared by bulleted, numbered and checklist items. */
export interface RichDocListItemNode {
  id: string
  children: RichDocListItemNode[]
}

interface NestedIdNode {
  node: { id: string }
  /** Path relative to the block, e.g. ['data', 'items', 0, 'id']. */
  path: (string | number)[]
}

function collectListItemNodes(
  items: readonly RichDocListItemNode[],
  basePath: (string | number)[],
  out: NestedIdNode[]
): void {
  items.forEach((item, index) => {
    const itemPath = [...basePath, index]
    out.push({ node: item, path: [...itemPath, 'id'] })
    if (item.children.length > 0)
      collectListItemNodes(item.children, [...itemPath, 'children'], out)
  })
}

/**
 * Single traversal for every nested ID holder. Blocks that gain nested IDs
 * extend this switch; collection, duplicate detection and regeneration all
 * follow it.
 */
function collectNestedIdNodes(block: RichDocBlock): NestedIdNode[] {
  const nodes: NestedIdNode[] = []
  switch (block.type) {
    case 'bulleted-list':
    case 'numbered-list':
    case 'checklist':
      collectListItemNodes(block.data.items, ['data', 'items'], nodes)
      break
    case 'acceptance-criteria':
    case 'verification':
      block.data.items.forEach((item, index) => {
        nodes.push({ node: item, path: ['data', 'items', index, 'id'] })
      })
      break
    default:
      break
  }
  return nodes
}

export function collectRichDocIds(doc: RichDoc): RichDocIdOccurrence[] {
  const occurrences: RichDocIdOccurrence[] = []
  doc.blocks.forEach((block, index) => {
    const blockPath: (string | number)[] = ['blocks', index]
    occurrences.push({ id: block.id, path: [...blockPath, 'id'] })
    for (const nested of collectNestedIdNodes(block)) {
      occurrences.push({
        id: nested.node.id,
        path: [...blockPath, ...nested.path],
      })
    }
  })
  return occurrences
}

export function findDuplicateRichDocIds(doc: RichDoc): RichDocDuplicateId[] {
  const seen = new Map<string, (string | number)[][]>()
  for (const occurrence of collectRichDocIds(doc)) {
    const paths = seen.get(occurrence.id)
    if (paths) paths.push(occurrence.path)
    else seen.set(occurrence.id, [occurrence.path])
  }
  const duplicates: RichDocDuplicateId[] = []
  for (const [id, paths] of seen) {
    if (paths.length > 1) duplicates.push({ id, paths })
  }
  return duplicates
}

export interface RichDocListMeasurement {
  /** Nesting levels; top-level items are depth 1, an empty list is 0. */
  depth: number
  /** Total items including nested children. */
  count: number
}

export function measureRichDocListItems(
  items: readonly RichDocListItemNode[]
): RichDocListMeasurement {
  let depth = 0
  let count = 0
  const visit = (nodes: readonly RichDocListItemNode[], level: number) => {
    if (nodes.length === 0) return
    if (level > depth) depth = level
    for (const node of nodes) {
      count += 1
      visit(node.children, level + 1)
    }
  }
  visit(items, 1)
  return { depth, count }
}

/**
 * Deep-clone a document with fresh IDs on every block and nested item.
 * Copy/duplicate flows must use this; ordinary edits preserve IDs.
 */
export function regenerateRichDocIds(doc: RichDoc): RichDoc {
  const clone: RichDoc = structuredClone(doc)
  for (const block of clone.blocks) {
    block.id = createRichDocBlockId()
    for (const nested of collectNestedIdNodes(block)) {
      nested.node.id = createRichDocBlockId()
    }
  }
  return clone
}
