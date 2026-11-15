export type DiffLineType = 'unchanged' | 'removed' | 'added'

export type DiffLine = {
  type: DiffLineType
  text: string
  oldLineNumber: number | null
  newLineNumber: number | null
}

const MAX_LCS_CELLS = 200_000

function splitLines(text: string): string[] {
  if (!text) return []
  return text.replaceAll('\r\n', '\n').split('\n')
}

function buildFallbackDiff(oldLines: string[], newLines: string[]): DiffLine[] {
  let prefix = 0
  while (
    prefix < oldLines.length &&
    prefix < newLines.length &&
    oldLines[prefix] === newLines[prefix]
  ) {
    prefix++
  }

  let suffix = 0
  while (
    suffix < oldLines.length - prefix &&
    suffix < newLines.length - prefix &&
    oldLines[oldLines.length - 1 - suffix] ===
      newLines[newLines.length - 1 - suffix]
  ) {
    suffix++
  }

  const lines: DiffLine[] = []
  for (let i = 0; i < prefix; i++) {
    lines.push({
      type: 'unchanged',
      text: oldLines[i]!,
      oldLineNumber: i + 1,
      newLineNumber: i + 1,
    })
  }
  for (let i = prefix; i < oldLines.length - suffix; i++) {
    lines.push({
      type: 'removed',
      text: oldLines[i]!,
      oldLineNumber: i + 1,
      newLineNumber: null,
    })
  }
  for (let j = prefix; j < newLines.length - suffix; j++) {
    lines.push({
      type: 'added',
      text: newLines[j]!,
      oldLineNumber: null,
      newLineNumber: j + 1,
    })
  }
  for (let k = 0; k < suffix; k++) {
    const oldIndex = oldLines.length - suffix + k
    const newIndex = newLines.length - suffix + k
    lines.push({
      type: 'unchanged',
      text: oldLines[oldIndex]!,
      oldLineNumber: oldIndex + 1,
      newLineNumber: newIndex + 1,
    })
  }
  return lines
}

/**
 * Computes a line-by-line diff between the expected 876 rule body and the
 * repository's observed file contents without external dependencies.
 */
export function computeLineDiff(expected: string, observed: string): DiffLine[] {
  const oldLines = splitLines(expected)
  const newLines = splitLines(observed)
  const m = oldLines.length
  const n = newLines.length

  if (m === 0 && n === 0) return []
  if (m * n > MAX_LCS_CELLS) return buildFallbackDiff(oldLines, newLines)

  const width = n + 1
  const dp = new Int32Array((m + 1) * width)

  for (let i = m - 1; i >= 0; i--) {
    const rowOffset = i * width
    const nextRowOffset = (i + 1) * width
    for (let j = n - 1; j >= 0; j--) {
      if (oldLines[i] === newLines[j]) {
        dp[rowOffset + j] = dp[nextRowOffset + j + 1]! + 1
      } else {
        const down = dp[nextRowOffset + j]!
        const right = dp[rowOffset + j + 1]!
        dp[rowOffset + j] = down >= right ? down : right
      }
    }
  }

  const result: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (oldLines[i] === newLines[j]) {
      result.push({
        type: 'unchanged',
        text: oldLines[i]!,
        oldLineNumber: i + 1,
        newLineNumber: j + 1,
      })
      i++
      j++
    } else if (dp[(i + 1) * width + j]! >= dp[i * width + (j + 1)]!) {
      result.push({
        type: 'removed',
        text: oldLines[i]!,
        oldLineNumber: i + 1,
        newLineNumber: null,
      })
      i++
    } else {
      result.push({
        type: 'added',
        text: newLines[j]!,
        oldLineNumber: null,
        newLineNumber: j + 1,
      })
      j++
    }
  }

  while (i < m) {
    result.push({
      type: 'removed',
      text: oldLines[i]!,
      oldLineNumber: i + 1,
      newLineNumber: null,
    })
    i++
  }

  while (j < n) {
    result.push({
      type: 'added',
      text: newLines[j]!,
      oldLineNumber: null,
      newLineNumber: j + 1,
    })
    j++
  }

  return result
}
