/**
 * Line diff for Markdown revision history. Mirrors the A2 block diff's
 * op vocabulary (added/removed, never generated HTML) over normalized
 * lines. Bounded: inputs over the caps degrade to a single replacement
 * summary instead of an O(n*m) blowup.
 */

export const RICHDOC_TEXTDIFF_MAX_LINES = 2000
export const RICHDOC_TEXTDIFF_MAX_LINE_CHARS = 4000

export type RichDocLineOp =
  | { op: 'context'; text: string }
  | { op: 'added'; text: string }
  | { op: 'removed'; text: string }

export interface RichDocLineDiff {
  ops: RichDocLineOp[]
  added: number
  removed: number
  /** True when caps forced a coarse whole-body replacement. */
  truncated: boolean
}

function splitLines(body: string): string[] {
  return body.replace(/\r\n?/g, '\n').split('\n')
}

function withinCaps(lines: string[]): boolean {
  if (lines.length > RICHDOC_TEXTDIFF_MAX_LINES) return false
  return lines.every((line) => line.length <= RICHDOC_TEXTDIFF_MAX_LINE_CHARS)
}

/** Classic LCS table over lines; callers guarantee the caps. */
function lcsTable(before: string[], after: string[]): number[][] {
  const rows = before.length + 1
  const cols = after.length + 1
  const table: number[][] = Array.from({ length: rows }, () =>
    new Array<number>(cols).fill(0)
  )
  for (let i = rows - 2; i >= 0; i -= 1) {
    for (let j = cols - 2; j >= 0; j -= 1) {
      table[i]![j]! =
        before[i] === after[j]
          ? (table[i + 1]![j + 1] ?? 0) + 1
          : Math.max(table[i + 1]![j] ?? 0, table[i]![j + 1] ?? 0)
    }
  }
  return table
}

export function diffMarkdownLines(
  beforeBody: string,
  afterBody: string
): RichDocLineDiff {
  const before = splitLines(beforeBody)
  const after = splitLines(afterBody)
  if (!withinCaps(before) || !withinCaps(after)) {
    return {
      ops:
        beforeBody === afterBody
          ? []
          : [
              { op: 'removed', text: beforeBody },
              { op: 'added', text: afterBody },
            ],
      added: beforeBody === afterBody ? 0 : 1,
      removed: beforeBody === afterBody ? 0 : 1,
      truncated: true,
    }
  }
  const table = lcsTable(before, after)
  const ops: RichDocLineOp[] = []
  let added = 0
  let removed = 0
  let i = 0
  let j = 0
  while (i < before.length || j < after.length) {
    if (i < before.length && j < after.length && before[i] === after[j]) {
      ops.push({ op: 'context', text: before[i] as string })
      i += 1
      j += 1
    } else if (
      i < before.length &&
      (j >= after.length ||
        (table[i + 1]?.[j] ?? 0) >= (table[i]?.[j + 1] ?? 0))
    ) {
      ops.push({ op: 'removed', text: before[i] as string })
      removed += 1
      i += 1
    } else {
      ops.push({ op: 'added', text: after[j] as string })
      added += 1
      j += 1
    }
  }
  return { ops, added, removed, truncated: false }
}

/** Merge independent line edits; overlapping replacements require review. */
export function mergeMarkdownLines(
  base: string,
  ours: string,
  theirs: string
): string | null {
  if (ours === theirs || theirs === base) return ours
  if (ours === base) return theirs
  type Edit = { start: number; end: number; lines: string[] }
  function edits(body: string): Edit[] | null {
    const diff = diffMarkdownLines(base, body)
    if (diff.truncated) return null
    const result: Edit[] = []
    let offset = 0
    let edit: Edit | null = null
    for (const op of diff.ops) {
      if (op.op === 'context') {
        if (edit) result.push(edit)
        edit = null
        offset++
      } else {
        edit ??= { start: offset, end: offset, lines: [] }
        if (op.op === 'removed') edit.end = ++offset
        else edit.lines.push(op.text)
      }
    }
    if (edit) result.push(edit)
    return result
  }
  const left = edits(ours)
  const right = edits(theirs)
  if (!left || !right) return null
  const combined = [...left]
  for (const edit of right) {
    let duplicate = false
    for (const other of left) {
      if (
        edit.start === other.start &&
        edit.end === other.end &&
        JSON.stringify(edit.lines) === JSON.stringify(other.lines)
      ) {
        duplicate = true
        break
      }
      // Two insertions at one boundary, or an insertion touching a replaced
      // range, have ambiguous ordering and need human/agent repair.
      const overlaps =
        edit.start === edit.end || other.start === other.end
          ? edit.start <= other.end && other.start <= edit.end
          : edit.start < other.end && other.start < edit.end
      if (overlaps) return null
    }
    if (!duplicate) combined.push(edit)
  }
  const lines = splitLines(base)
  for (const edit of combined.sort((a, b) => b.start - a.start))
    lines.splice(edit.start, edit.end - edit.start, ...edit.lines)
  return lines.join('\n')
}
