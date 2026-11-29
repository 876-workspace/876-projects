import { createTwoFilesPatch, diffLines } from 'diff'
import type {
  PlanImportContent,
  PlanImportInput,
  PlanImportResult,
} from '@876/projects'

type Value = PlanImportContent[string]
type Preference = PlanImportInput['prefer']
type Edit = { start: number; end: number; lines: string[] }
type Sync = NonNullable<PlanImportResult['sync']>[string]

const equal = (left: unknown, right: unknown) =>
  JSON.stringify(left) === JSON.stringify(right)

const lines = (text: string) => text.match(/[^\n]*\n|[^\n]+$/g) ?? []

function edits(base: string, next: string): Edit[] | undefined {
  const changes = diffLines(base, next, { maxEditLength: 2000 })
  if (!changes) return undefined
  const result: Edit[] = []
  let offset = 0
  let pending: Edit | undefined
  for (const change of changes) {
    const content = lines(change.value)
    if (!change.added && !change.removed) {
      if (pending) result.push(pending)
      pending = undefined
      offset += content.length
      continue
    }
    pending ??= { start: offset, end: offset, lines: [] }
    if (change.removed) {
      offset += content.length
      pending.end = offset
    } else {
      pending.lines = content
    }
  }
  if (pending) result.push(pending)
  return result
}

function overlaps(a: Edit, b: Edit): boolean {
  if (a.start === b.start) return true
  return a.start < b.end && b.start < a.end
}

function mergeText(
  base: string,
  repo: string,
  remote: string,
  prefer: Preference
) {
  const first = edits(base, prefer === '876' ? remote : repo)
  const second = edits(base, prefer === '876' ? repo : remote)
  if (!first || !second)
    return prefer === 'repo' ? repo : prefer === '876' ? remote : undefined

  const merged = [...first]
  for (const edit of second) {
    const intersecting = first.filter((other) => overlaps(other, edit))
    if (intersecting.length === 0) merged.push(edit)
    else if (!prefer && !intersecting.every((other) => equal(other, edit)))
      return undefined
  }

  const original = lines(base)
  const result: string[] = []
  let offset = 0
  for (const edit of merged.sort((a, b) => a.start - b.start)) {
    result.push(...original.slice(offset, edit.start), ...edit.lines)
    offset = edit.end
  }
  result.push(...original.slice(offset))
  return result.join('')
}

function renderContent(content: PlanImportContent): string {
  return Object.entries(content)
    .map(
      ([field, value]) =>
        `[${field}]\n${Array.isArray(value) ? value.join('\n') : (value ?? '')}\n`
    )
    .join('\n')
}

export function resolveImportContent<T extends PlanImportContent>(
  path: string,
  repo: T,
  remote: T,
  base: PlanImportContent | undefined,
  prefer: Preference,
  remoteMayHaveChanged: boolean
):
  | { action: 'unchanged' | 'updated'; content: T; sync: Sync }
  | { action: 'conflict'; sync: Sync } {
  const content = { ...repo }
  const fields = Object.keys(repo) as Array<keyof T>
  for (const field of fields) {
    const local = repo[field]
    const stored = remote[field]
    const ancestor: Value | undefined =
      base && Object.hasOwn(base, field) ? base[field] : undefined
    if (
      equal(local, stored) ||
      equal(stored, ancestor) ||
      (ancestor === undefined && !remoteMayHaveChanged)
    )
      continue
    if (equal(local, ancestor)) {
      content[field] = stored
      continue
    }
    if (
      typeof ancestor === 'string' &&
      typeof local === 'string' &&
      typeof stored === 'string'
    ) {
      const merged = mergeText(ancestor, local, stored, prefer)
      if (merged !== undefined) {
        Object.assign(content, { [field]: merged })
        continue
      }
    }
    if (prefer === 'repo') continue
    if (prefer === '876') {
      content[field] = stored
      continue
    }
    return {
      action: 'conflict',
      sync: {
        diff:
          createTwoFilesPatch(
            `repo/${path}`,
            `876/${path}`,
            renderContent(repo),
            renderContent(remote),
            undefined,
            undefined,
            { maxEditLength: 2000 }
          ) ?? 'Diff exceeds the maximum number of changed lines.',
      },
    }
  }
  return {
    action: fields.every((field) => equal(content[field], remote[field]))
      ? 'unchanged'
      : 'updated',
    content,
    sync: {
      base: content,
      ...(!fields.every((field) => equal(content[field], repo[field]))
        ? { repo: content }
        : {}),
    },
  }
}
