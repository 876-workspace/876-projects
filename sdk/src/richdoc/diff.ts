import type { RichDoc, RichDocBlock } from './schema.js'

/**
 * Normalized block diff on stable IDs and data, never generated HTML.
 * Reordering alone reports moves; only data changes report changed.
 */

export interface RichDocAdded {
  op: 'added'
  id: string
  /** Index in the after document. */
  index: number
  block: RichDocBlock
}

export interface RichDocRemoved {
  op: 'removed'
  id: string
  /** Index in the before document. */
  index: number
  block: RichDocBlock
}

export interface RichDocMoved {
  op: 'moved'
  id: string
  from: number
  to: number
}

export interface RichDocChanged {
  op: 'changed'
  id: string
  /** Index in the after document. */
  index: number
  before: RichDocBlock
  after: RichDocBlock
}

export interface RichDocDiff {
  added: RichDocAdded[]
  removed: RichDocRemoved[]
  moved: RichDocMoved[]
  changed: RichDocChanged[]
}

function canonicalBlock(block: RichDocBlock): string {
  return JSON.stringify(block)
}

/** Longest common subsequence over the shared ID sequence. */
function longestCommonIds(before: string[], after: string[]): Set<string> {
  const rows = before.length + 1
  const cols = after.length + 1
  const table: number[][] = Array.from({ length: rows }, () =>
    new Array<number>(cols).fill(0)
  )
  for (let i = rows - 2; i >= 0; i -= 1) {
    for (let j = cols - 2; j >= 0; j -= 1) {
      if (before[i] === after[j]) {
        table[i]![j] = (table[i + 1]?.[j + 1] ?? 0) + 1
      } else {
        table[i]![j] = Math.max(table[i + 1]?.[j] ?? 0, table[i]?.[j + 1] ?? 0)
      }
    }
  }
  const kept = new Set<string>()
  let i = 0
  let j = 0
  while (i < before.length && j < after.length) {
    if (before[i] === after[j]) {
      kept.add(before[i] as string)
      i += 1
      j += 1
    } else if ((table[i + 1]?.[j] ?? 0) >= (table[i]?.[j + 1] ?? 0)) {
      i += 1
    } else {
      j += 1
    }
  }
  return kept
}

export function diffRichDocs(before: RichDoc, after: RichDoc): RichDocDiff {
  const beforeIndex = new Map<string, { block: RichDocBlock; index: number }>()
  before.blocks.forEach((block, index) => {
    if (!beforeIndex.has(block.id)) beforeIndex.set(block.id, { block, index })
  })
  const afterIndex = new Map<string, { block: RichDocBlock; index: number }>()
  after.blocks.forEach((block, index) => {
    if (!afterIndex.has(block.id)) afterIndex.set(block.id, { block, index })
  })

  const added: RichDocAdded[] = []
  const removed: RichDocRemoved[] = []
  const moved: RichDocMoved[] = []
  const changed: RichDocChanged[] = []

  for (const [id, entry] of afterIndex) {
    if (!beforeIndex.has(id)) {
      added.push({ op: 'added', id, index: entry.index, block: entry.block })
    }
  }
  for (const [id, entry] of beforeIndex) {
    if (!afterIndex.has(id)) {
      removed.push({
        op: 'removed',
        id,
        index: entry.index,
        block: entry.block,
      })
    }
  }

  const sharedBefore = before.blocks
    .map((block) => block.id)
    .filter((id) => afterIndex.has(id))
  const sharedAfter = after.blocks
    .map((block) => block.id)
    .filter((id) => beforeIndex.has(id))
  const stable = longestCommonIds(sharedBefore, sharedAfter)

  for (const id of sharedAfter) {
    const from = beforeIndex.get(id)
    const to = afterIndex.get(id)
    if (!from || !to) continue
    if (!stable.has(id)) {
      moved.push({ op: 'moved', id, from: from.index, to: to.index })
    }
    if (canonicalBlock(from.block) !== canonicalBlock(to.block)) {
      changed.push({
        op: 'changed',
        id,
        index: to.index,
        before: from.block,
        after: to.block,
      })
    }
  }

  added.sort((a, b) => a.index - b.index)
  removed.sort((a, b) => a.index - b.index)
  moved.sort((a, b) => a.to - b.to)
  changed.sort((a, b) => a.index - b.index)
  return { added, removed, moved, changed }
}

/** True when two revisions hold identical blocks in identical order. */
export function richDocsEqual(before: RichDoc, after: RichDoc): boolean {
  if (before.blocks.length !== after.blocks.length) return false
  return before.blocks.every(
    (block, index) =>
      block.id === after.blocks[index]?.id &&
      canonicalBlock(block) ===
        canonicalBlock(after.blocks[index] as RichDocBlock)
  )
}
