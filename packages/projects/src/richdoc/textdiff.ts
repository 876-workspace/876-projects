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
