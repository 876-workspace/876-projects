import type { z } from 'zod'

import { findDuplicateRichDocIds, measureRichDocListItems } from './ids.js'
import {
  RICHDOC_MAX_DOCUMENT_BYTES,
  RICHDOC_MAX_DOCUMENT_CHARS,
  RICHDOC_MAX_LIST_DEPTH,
  RICHDOC_MAX_LIST_ITEMS,
  RICHDOC_SCHEMA,
  RICHDOC_VERSION,
  isRichDocBlockType,
  richDocSchema,
  type RichDoc,
} from './schema.js'

export type RichDocIssueCode =
  | 'richdoc/unknown-schema'
  | 'richdoc/unsupported-version'
  | 'richdoc/unknown-block-type'
  | 'richdoc/unknown-field'
  | 'richdoc/duplicate-id'
  | 'richdoc/duplicate-mark'
  | 'richdoc/unsafe-url'
  | 'richdoc/limit-exceeded'
  | 'richdoc/nesting-too-deep'
  | 'richdoc/invalid-reference'
  | 'richdoc/comment-block-not-allowed'
  | 'richdoc/comment-reference-not-allowed'
  | 'richdoc/invalid'
  | 'richdoc/exhibit-limit-exceeded'

export interface RichDocIssue {
  code: RichDocIssueCode
  message: string
  path: (string | number)[]
  blockId?: string
}

export type RichDocValidation =
  { success: true; doc: RichDoc } | { success: false; issues: RichDocIssue[] }

export class RichDocError extends Error {
  issues: RichDocIssue[]

  constructor(issues: RichDocIssue[]) {
    super(issues[0]?.message ?? 'Invalid RichDoc document.')
    this.name = 'RichDocError'
    this.issues = issues
  }
}

type ZodIssue = z.ZodError['issues'][number]

const RICHDOC_ISSUE_CODES: ReadonlySet<string> = new Set([
  'richdoc/unknown-schema',
  'richdoc/unsupported-version',
  'richdoc/unknown-block-type',
  'richdoc/unknown-field',
  'richdoc/duplicate-id',
  'richdoc/duplicate-mark',
  'richdoc/unsafe-url',
  'richdoc/limit-exceeded',
  'richdoc/nesting-too-deep',
  'richdoc/invalid-reference',
  'richdoc/comment-block-not-allowed',
  'richdoc/comment-reference-not-allowed',
  'richdoc/invalid',
  'richdoc/exhibit-limit-exceeded',
])

function blockIdAtPath(
  input: unknown,
  path: (string | number)[]
): string | undefined {
  if (path[0] !== 'blocks' || typeof path[1] !== 'number') return undefined
  if (typeof input !== 'object' || input === null) return undefined
  const blocks = (input as { blocks?: unknown }).blocks
  if (!Array.isArray(blocks)) return undefined
  const block = blocks[path[1]] as { id?: unknown } | undefined
  return block && typeof block.id === 'string' ? block.id : undefined
}

function toRichDocIssue(issue: ZodIssue, input: unknown): RichDocIssue {
  const params = (issue as { params?: unknown }).params
  const coded =
    typeof params === 'object' && params !== null && 'code' in params
      ? (params as { code?: unknown }).code
      : undefined
  let code: RichDocIssueCode = 'richdoc/invalid'
  if (typeof coded === 'string' && RICHDOC_ISSUE_CODES.has(coded))
    code = coded as RichDocIssueCode
  else if (issue.code === 'unrecognized_keys') code = 'richdoc/unknown-field'
  else if (issue.code === 'too_big') code = 'richdoc/limit-exceeded'
  else if (
    issue.code === 'invalid_value' &&
    issue.path.length === 1 &&
    issue.path[0] === 'version'
  )
    code = 'richdoc/unsupported-version'

  const path = [...issue.path] as (string | number)[]
  const blockId = blockIdAtPath(input, path)
  return blockId === undefined
    ? { code, message: issue.message, path }
    : { code, message: issue.message, path, blockId }
}

function prescanBlocks(input: { blocks: unknown }): RichDocIssue[] | null {
  if (!Array.isArray(input.blocks)) {
    return [
      {
        code: 'richdoc/invalid',
        message: 'RichDoc blocks must be an array.',
        path: ['blocks'],
      },
    ]
  }
  const issues: RichDocIssue[] = []
  input.blocks.forEach((block, index) => {
    if (typeof block !== 'object' || block === null) {
      issues.push({
        code: 'richdoc/invalid',
        message: `Block ${index} must be an object.`,
        path: ['blocks', index],
      })
      return
    }
    const record = block as { type?: unknown; id?: unknown }
    if (record.type === 'exhibit') {
      const value = (block as { data?: { data?: unknown } }).data?.data
      if (exhibitExceedsBounds(value))
        issues.push({
          code: 'richdoc/exhibit-limit-exceeded',
          message: 'Exhibit data exceeds its structural or byte limits.',
          path: ['blocks', index, 'data', 'data'],
          ...(typeof record.id === 'string' ? { blockId: record.id } : {}),
        })
    }
    if (!isRichDocBlockType(record.type)) {
      const received =
        typeof record.type === 'string' ? `"${record.type}"` : 'missing'
      issues.push({
        code: 'richdoc/unknown-block-type',
        message: `Unknown block type ${received}; upgrade the reader or remove the block.`,
        path: ['blocks', index, 'type'],
        ...(typeof record.id === 'string' ? { blockId: record.id } : {}),
      })
    }
    if (
      record.type === 'bulleted-list' ||
      record.type === 'numbered-list' ||
      record.type === 'checklist'
    ) {
      const data = (block as { data?: { items?: unknown } }).data
      const issue = prescanListBounds(data?.items)
      if (issue)
        issues.push({
          ...issue,
          path: ['blocks', index, 'data', 'items'],
          ...(typeof record.id === 'string' ? { blockId: record.id } : {}),
        })
    }
  })
  return issues.length > 0 ? issues : null
}

function exhibitExceedsBounds(value: unknown): boolean {
  const pending = [{ value, depth: 0 }]
  const seen = new Set<object>()
  let count = 0
  while (pending.length) {
    const current = pending.pop()!
    if (++count > 10000 || current.depth > 20) return true
    if (typeof current.value === 'bigint') return true
    if (typeof current.value === 'string' && current.value.length > 20000)
      return true
    if (typeof current.value === 'object' && current.value !== null) {
      if (seen.has(current.value)) return true
      seen.add(current.value)
      for (const [key, child] of Object.entries(current.value)) {
        if (key.length > 20000) return true
        pending.push({ value: child, depth: current.depth + 1 })
      }
    }
  }
  const serialized = JSON.stringify(value)
  return (
    serialized !== undefined &&
    new TextEncoder().encode(serialized).length > 100000
  )
}

// Bound recursive input before Zod or ID traversal can exhaust the stack.
function prescanListBounds(items: unknown): RichDocIssue | null {
  const pending = [{ items, depth: 1 }]
  let count = 0
  while (pending.length > 0) {
    const current = pending.pop()!
    if (!Array.isArray(current.items) || current.items.length === 0) continue
    if (current.depth > RICHDOC_MAX_LIST_DEPTH)
      return {
        code: 'richdoc/nesting-too-deep',
        message: `List exceeds max nesting depth of ${RICHDOC_MAX_LIST_DEPTH}.`,
        path: [],
      }
    count += current.items.length
    if (count > RICHDOC_MAX_LIST_ITEMS)
      return {
        code: 'richdoc/limit-exceeded',
        message: `List exceeds max of ${RICHDOC_MAX_LIST_ITEMS} items.`,
        path: [],
      }
    for (const item of current.items) {
      if (typeof item === 'object' && item !== null)
        pending.push({
          items: (item as { children?: unknown }).children,
          depth: current.depth + 1,
        })
    }
  }
  return null
}

function checkDocumentWide(doc: RichDoc): RichDocIssue[] {
  const issues: RichDocIssue[] = []

  for (const duplicate of findDuplicateRichDocIds(doc)) {
    issues.push({
      code: 'richdoc/duplicate-id',
      message: `Duplicate ID "${duplicate.id}".`,
      path: duplicate.paths[1] ?? duplicate.paths[0] ?? [],
      blockId: duplicate.id,
    })
  }

  doc.blocks.forEach((block, index) => {
    if (
      block.type !== 'bulleted-list' &&
      block.type !== 'numbered-list' &&
      block.type !== 'checklist'
    )
      return
    const { depth, count } = measureRichDocListItems(block.data.items)
    if (depth > RICHDOC_MAX_LIST_DEPTH) {
      issues.push({
        code: 'richdoc/nesting-too-deep',
        message: `List exceeds max nesting depth of ${RICHDOC_MAX_LIST_DEPTH}.`,
        path: ['blocks', index, 'data', 'items'],
        blockId: block.id,
      })
    }
    if (count > RICHDOC_MAX_LIST_ITEMS) {
      issues.push({
        code: 'richdoc/limit-exceeded',
        message: `List exceeds max of ${RICHDOC_MAX_LIST_ITEMS} items.`,
        path: ['blocks', index, 'data', 'items'],
        blockId: block.id,
      })
    }
  })

  const serialized = JSON.stringify(doc)
  if (serialized.length > RICHDOC_MAX_DOCUMENT_CHARS) {
    issues.push({
      code: 'richdoc/limit-exceeded',
      message: `Document exceeds max of ${RICHDOC_MAX_DOCUMENT_CHARS} characters.`,
      path: [],
    })
  }
  if (
    new TextEncoder().encode(serialized).length > RICHDOC_MAX_DOCUMENT_BYTES
  ) {
    issues.push({
      code: 'richdoc/limit-exceeded',
      message: `Document exceeds max of ${RICHDOC_MAX_DOCUMENT_BYTES} bytes.`,
      path: [],
    })
  }

  return issues
}

/**
 * Canonical RichDoc validation: schema/version dispatch, unknown-type
 * detection, structural parsing and document-wide invariants. Never mutates
 * its input and never discards unknown content silently.
 */
export function validateRichDoc(input: unknown): RichDocValidation {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return {
      success: false,
      issues: [
        {
          code: 'richdoc/invalid',
          message: 'RichDoc must be an object.',
          path: [],
        },
      ],
    }
  }
  const record = input as { schema?: unknown; version?: unknown }

  if (record.schema !== RICHDOC_SCHEMA) {
    return {
      success: false,
      issues: [
        {
          code: 'richdoc/unknown-schema',
          message: `Unsupported document schema; expected "${RICHDOC_SCHEMA}".`,
          path: ['schema'],
        },
      ],
    }
  }

  if (record.version !== RICHDOC_VERSION) {
    const received =
      typeof record.version === 'number'
        ? `version ${record.version}`
        : 'a missing or invalid version'
    return {
      success: false,
      issues: [
        {
          code: 'richdoc/unsupported-version',
          message: `Unsupported RichDoc ${received}; supported versions: ${RICHDOC_VERSION}.`,
          path: ['version'],
        },
      ],
    }
  }

  const prescan = prescanBlocks(input as { blocks: unknown })
  if (prescan) return { success: false, issues: prescan }

  const parsed = richDocSchema.safeParse(input)
  if (!parsed.success) {
    return {
      success: false,
      issues: parsed.error.issues.map((issue) => toRichDocIssue(issue, input)),
    }
  }

  const wide = checkDocumentWide(parsed.data)
  if (wide.length > 0) return { success: false, issues: wide }

  return { success: true, doc: parsed.data }
}

/** Throwing variant of `validateRichDoc` for write paths. */
export function parseRichDoc(input: unknown): RichDoc {
  const result = validateRichDoc(input)
  if (!result.success) throw new RichDocError(result.issues)
  return result.doc
}
