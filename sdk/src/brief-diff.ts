export type BriefRevisionDiffField =
  | 'title'
  | 'objective'
  | 'scopePaths'
  | 'forbiddenPaths'
  | 'bodyMarkdown'

export type BriefRevisionDiffInput = {
  revision: number
  title: string
  objective: string | null
  bodyMarkdown: string
  scopePaths: readonly string[]
  forbiddenPaths: readonly string[]
}

export type BriefDiffLine = {
  type: 'same' | 'added' | 'removed'
  text: string
}

export type BriefRevisionDiff = {
  fromRevision: number
  toRevision: number
  fieldsChanged: BriefRevisionDiffField[]
  title?: { from: string; to: string }
  objective?: { from: string | null; to: string | null }
  scopePaths?: { added: string[]; removed: string[] }
  forbiddenPaths?: { added: string[]; removed: string[] }
  bodyLines: BriefDiffLine[]
  summary: string
}

const MAX_LCS_CELLS = 160_000

function normalizeLines(text: string): string[] {
  if (!text) return []
  return text.replace(/\r\n/g, '\n').split('\n')
}

function diffStringSet(
  from: readonly string[],
  to: readonly string[]
): { added: string[]; removed: string[] } | null {
  const fromSet = new Set(from)
  const toSet = new Set(to)
  const added = to.filter((item) => !fromSet.has(item))
  const removed = from.filter((item) => !toSet.has(item))
  if (added.length === 0 && removed.length === 0) return null
  return { added, removed }
}

function diffLines(fromText: string, toText: string): BriefDiffLine[] {
  const a = normalizeLines(fromText)
  const b = normalizeLines(toText)
  if (a.length === 0 && b.length === 0) return []

  let prefix = 0
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) {
    prefix++
  }

  let suffix = 0
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix++
  }

  const midA = a.slice(prefix, a.length - suffix)
  const midB = b.slice(prefix, b.length - suffix)

  const result: BriefDiffLine[] = []
  for (let i = 0; i < prefix; i++) {
    result.push({ type: 'same', text: a[i]! })
  }

  if (midA.length === 0) {
    for (const line of midB) result.push({ type: 'added', text: line })
  } else if (midB.length === 0) {
    for (const line of midA) result.push({ type: 'removed', text: line })
  } else if (midA.length * midB.length > MAX_LCS_CELLS) {
    for (const line of midA) result.push({ type: 'removed', text: line })
    for (const line of midB) result.push({ type: 'added', text: line })
  } else {
    const rows = midA.length
    const cols = midB.length
    const table = new Uint32Array((rows + 1) * (cols + 1))
    const stride = cols + 1
    for (let i = rows - 1; i >= 0; i--) {
      for (let j = cols - 1; j >= 0; j--) {
        if (midA[i] === midB[j]) {
          table[i * stride + j] = table[(i + 1) * stride + (j + 1)]! + 1
        } else {
          const down = table[(i + 1) * stride + j]!
          const right = table[i * stride + (j + 1)]!
          table[i * stride + j] = down >= right ? down : right
        }
      }
    }

    let i = 0
    let j = 0
    while (i < rows && j < cols) {
      if (midA[i] === midB[j]) {
        result.push({ type: 'same', text: midA[i]! })
        i++
        j++
      } else if (table[(i + 1) * stride + j]! >= table[i * stride + (j + 1)]!) {
        result.push({ type: 'removed', text: midA[i]! })
        i++
      } else {
        result.push({ type: 'added', text: midB[j]! })
        j++
      }
    }
    while (i < rows) {
      result.push({ type: 'removed', text: midA[i]! })
      i++
    }
    while (j < cols) {
      result.push({ type: 'added', text: midB[j]! })
      j++
    }
  }

  for (let i = a.length - suffix; i < a.length; i++) {
    result.push({ type: 'same', text: a[i]! })
  }
  return result
}

export function diffBriefRevisions(
  from: BriefRevisionDiffInput,
  to: BriefRevisionDiffInput
): BriefRevisionDiff {
  const fieldsChanged: BriefRevisionDiffField[] = []
  const summaryParts: string[] = []

  let title: BriefRevisionDiff['title']
  if (from.title !== to.title) {
    fieldsChanged.push('title')
    title = { from: from.title, to: to.title }
    summaryParts.push(`Title changed from "${from.title}" to "${to.title}".`)
  }

  let objective: BriefRevisionDiff['objective']
  if ((from.objective ?? null) !== (to.objective ?? null)) {
    fieldsChanged.push('objective')
    objective = { from: from.objective ?? null, to: to.objective ?? null }
    summaryParts.push('Objective updated.')
  }

  const scopePaths = diffStringSet(from.scopePaths, to.scopePaths) ?? undefined
  if (scopePaths) {
    fieldsChanged.push('scopePaths')
    const parts: string[] = []
    if (scopePaths.added.length > 0)
      parts.push(`added ${scopePaths.added.join(', ')}`)
    if (scopePaths.removed.length > 0)
      parts.push(`removed ${scopePaths.removed.join(', ')}`)
    summaryParts.push(`Scope paths: ${parts.join('; ')}.`)
  }

  const forbiddenPaths =
    diffStringSet(from.forbiddenPaths, to.forbiddenPaths) ?? undefined
  if (forbiddenPaths) {
    fieldsChanged.push('forbiddenPaths')
    const parts: string[] = []
    if (forbiddenPaths.added.length > 0)
      parts.push(`added ${forbiddenPaths.added.join(', ')}`)
    if (forbiddenPaths.removed.length > 0)
      parts.push(`removed ${forbiddenPaths.removed.join(', ')}`)
    summaryParts.push(`Forbidden paths: ${parts.join('; ')}.`)
  }

  const bodyLines = diffLines(from.bodyMarkdown, to.bodyMarkdown)
  const addedCount = bodyLines.filter((line) => line.type === 'added').length
  const removedCount = bodyLines.filter(
    (line) => line.type === 'removed'
  ).length
  if (addedCount > 0 || removedCount > 0) {
    fieldsChanged.push('bodyMarkdown')
    summaryParts.push(
      `Body changed (+${addedCount} / -${removedCount} lines).`
    )
  }

  const summary =
    summaryParts.length > 0
      ? `r${from.revision} -> r${to.revision}: ${summaryParts.join(' ')}`
      : `r${from.revision} -> r${to.revision}: no content differences.`

  return {
    fromRevision: from.revision,
    toRevision: to.revision,
    fieldsChanged,
    ...(title ? { title } : {}),
    ...(objective ? { objective } : {}),
    ...(scopePaths ? { scopePaths } : {}),
    ...(forbiddenPaths ? { forbiddenPaths } : {}),
    bodyLines,
    summary,
  }
}

export function formatBriefDiffMarkdown(
  diff: BriefRevisionDiff,
  options: { maxBodyLines?: number } = {}
): string {
  const maxBodyLines = options.maxBodyLines ?? 24
  const lines: string[] = [diff.summary]

  if (diff.objective) {
    lines.push(
      `Objective: ${diff.objective.to ?? '(cleared)'}`
    )
  }

  const changedBody = diff.bodyLines.filter((line) => line.type !== 'same')
  if (changedBody.length > 0) {
    const shown = changedBody.slice(0, maxBodyLines)
    lines.push('```diff')
    for (const line of shown) {
      lines.push(`${line.type === 'added' ? '+' : '-'} ${line.text}`)
    }
    if (changedBody.length > shown.length) {
      lines.push(`... (${changedBody.length - shown.length} more changed lines)`)
    }
    lines.push('```')
  }

  return lines.join('\n')
}
