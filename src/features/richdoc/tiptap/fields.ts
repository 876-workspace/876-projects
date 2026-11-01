import type { RichDocRichText } from '@876/projects/richdoc'

/**
 * Scalar-field descriptors for structured and scalar blocks. The card form
 * edits these losslessly; richtext renders read-only through the shared
 * static renderer so marks are never simplified by editing.
 */

export type RichdocFieldKind =
  'text' | 'textarea' | 'code' | 'url' | 'number' | 'enum' | 'datetime'

export interface RichdocField {
  /** Path into the block data object. */
  path: string[]
  label: string
  kind: RichdocFieldKind
  required?: boolean
  options?: ReadonlyArray<{ value: string; label: string }>
  min?: number
  urlKind?: 'link' | 'media'
}

export interface RichdocRowList {
  /** Path to the row array in the block data object. */
  path: string[]
  label: string
  addLabel: string
  /** Editable scalar cells per row. */
  fields: RichdocField[]
  minRows: number
  maxRows: number
}

export interface RichdocBlockCard {
  title: string
  fields: RichdocField[]
  rows: RichdocRowList[]
  /** Richtext paths rendered read-only (dot-joined for nested rows). */
  preview: string[]
  note?: string
}

const STATUS_ACTIVE = [
  { value: 'pending', label: 'Pending' },
  { value: 'active', label: 'Active' },
  { value: 'done', label: 'Done' },
] as const

export const RICHDOC_BLOCK_CARDS: Record<string, RichdocBlockCard> = {
  decision: {
    title: 'Decision',
    fields: [
      {
        path: ['status'],
        label: 'Status',
        kind: 'enum',
        required: true,
        options: [
          { value: 'proposed', label: 'Proposed' },
          { value: 'accepted', label: 'Accepted' },
          { value: 'rejected', label: 'Rejected' },
          { value: 'superseded', label: 'Superseded' },
        ],
      },
      { path: ['decidedBy'], label: 'Decided by', kind: 'text' },
      { path: ['decidedAt'], label: 'Decided at', kind: 'datetime' },
    ],
    rows: [
      {
        path: ['options'],
        label: 'Options',
        addLabel: 'Add option',
        minRows: 0,
        maxRows: 6,
        fields: [
          { path: ['id'], label: 'ID', kind: 'text', required: true },
          { path: ['label'], label: 'Label', kind: 'text', required: true },
          { path: ['description'], label: 'Description', kind: 'text' },
        ],
      },
    ],
    preview: ['title', 'content'],
  },
  risk: {
    title: 'Risk',
    fields: [
      {
        path: ['severity'],
        label: 'Severity',
        kind: 'enum',
        required: true,
        options: [
          { value: 'low', label: 'Low' },
          { value: 'medium', label: 'Medium' },
          { value: 'high', label: 'High' },
          { value: 'critical', label: 'Critical' },
        ],
      },
    ],
    rows: [],
    preview: ['title', 'content', 'mitigation'],
  },
  'acceptance-criteria': {
    title: 'Acceptance criteria',
    fields: [],
    rows: [
      {
        path: ['items'],
        label: 'Criteria',
        addLabel: 'Add criterion',
        fields: [
          {
            path: ['status'],
            label: 'Status',
            kind: 'enum',
            required: true,
            options: [
              { value: 'pending', label: 'Pending' },
              { value: 'passed', label: 'Passed' },
              { value: 'failed', label: 'Failed' },
              { value: 'waived', label: 'Waived' },
            ],
          },
        ],
        minRows: 1,
        maxRows: 200,
      },
    ],
    preview: ['items[].content'],
  },
  verification: {
    title: 'Verification check',
    fields: [],
    rows: [
      {
        path: ['items'],
        label: 'Checks',
        addLabel: 'Add check',
        fields: [
          {
            path: ['status'],
            label: 'Status',
            kind: 'enum',
            required: true,
            options: [
              { value: 'pending', label: 'Pending' },
              { value: 'passed', label: 'Passed' },
              { value: 'failed', label: 'Failed' },
              { value: 'skipped', label: 'Skipped' },
            ],
          },
        ],
        minRows: 1,
        maxRows: 200,
      },
    ],
    preview: ['items[].content'],
  },
  timeline: {
    title: 'Timeline',
    fields: [],
    rows: [
      {
        path: ['entries'],
        label: 'Entries',
        addLabel: 'Add entry',
        fields: [
          { path: ['at'], label: 'Date', kind: 'datetime' },
          {
            path: ['status'],
            label: 'Status',
            kind: 'enum',
            options: [
              { value: 'upcoming', label: 'Upcoming' },
              { value: 'active', label: 'Active' },
              { value: 'done', label: 'Done' },
            ],
          },
        ],
        minRows: 1,
        maxRows: 200,
      },
    ],
    preview: ['title', 'entries[].label'],
  },
  architecture: {
    title: 'Architecture',
    fields: [],
    rows: [
      {
        path: ['nodes'],
        label: 'Nodes',
        addLabel: 'Add node',
        fields: [
          { path: ['key'], label: 'Key', kind: 'text', required: true },
          { path: ['label'], label: 'Label', kind: 'text', required: true },
          {
            path: ['kind'],
            label: 'Kind',
            kind: 'enum',
            options: [
              { value: 'service', label: 'Service' },
              { value: 'store', label: 'Store' },
              { value: 'actor', label: 'Actor' },
              { value: 'external', label: 'External' },
            ],
          },
        ],
        minRows: 1,
        maxRows: 50,
      },
      {
        path: ['flows'],
        label: 'Flows',
        addLabel: 'Add flow',
        fields: [
          { path: ['from'], label: 'From', kind: 'text', required: true },
          { path: ['to'], label: 'To', kind: 'text', required: true },
          { path: ['label'], label: 'Label', kind: 'text' },
        ],
        minRows: 0,
        maxRows: 100,
      },
    ],
    preview: ['title', 'summary'],
  },
  comparison: {
    title: 'Comparison',
    fields: [],
    rows: [],
    preview: ['title', 'columns[].heading', 'columns[].items[]'],
    note: 'Columns edit as text in a follow-up; values are preserved.',
  },
  'before-after': {
    title: 'Before / after',
    fields: [
      { path: ['before', 'label'], label: 'Before label', kind: 'text' },
      { path: ['after', 'label'], label: 'After label', kind: 'text' },
    ],
    rows: [],
    preview: ['title', 'before.content', 'after.content'],
  },
  'implementation-sequence': {
    title: 'Implementation sequence',
    fields: [],
    rows: [
      {
        path: ['steps'],
        label: 'Steps',
        addLabel: 'Add step',
        fields: [
          {
            path: ['status'],
            label: 'Status',
            kind: 'enum',
            options: [...STATUS_ACTIVE],
          },
        ],
        minRows: 1,
        maxRows: 100,
      },
    ],
    preview: ['title', 'steps[].label', 'steps[].detail'],
  },
  'api-sample': {
    title: 'API sample',
    fields: [
      {
        path: ['method'],
        label: 'Method',
        kind: 'enum',
        options: [
          'GET',
          'POST',
          'PUT',
          'PATCH',
          'DELETE',
          'HEAD',
          'OPTIONS',
        ].map((method) => ({ value: method, label: method })),
      },
      { path: ['endpoint'], label: 'Endpoint', kind: 'text' },
      { path: ['language'], label: 'Language', kind: 'text' },
      { path: ['request'], label: 'Request', kind: 'code' },
      { path: ['response'], label: 'Response', kind: 'code' },
    ],
    rows: [],
    preview: ['title'],
  },
  'ui-mockup': {
    title: 'UI mockup',
    fields: [
      {
        path: ['viewport'],
        label: 'Viewport',
        kind: 'enum',
        required: true,
        options: [
          { value: 'mobile', label: 'Mobile' },
          { value: 'tablet', label: 'Tablet' },
          { value: 'desktop', label: 'Desktop' },
        ],
      },
    ],
    rows: [
      {
        path: ['annotations'],
        label: 'Annotations',
        addLabel: 'Add annotation',
        fields: [
          { path: ['label'], label: 'Label', kind: 'text', required: true },
          { path: ['note'], label: 'Note', kind: 'text' },
        ],
        minRows: 0,
        maxRows: 50,
      },
    ],
    preview: ['title', 'description'],
  },
  'change-summary': {
    title: 'Change summary',
    fields: [],
    rows: [
      {
        path: ['changes'],
        label: 'Changes',
        addLabel: 'Add change',
        fields: [
          {
            path: ['kind'],
            label: 'Kind',
            kind: 'enum',
            required: true,
            options: [
              { value: 'added', label: 'Added' },
              { value: 'changed', label: 'Changed' },
              { value: 'removed', label: 'Removed' },
              { value: 'fixed', label: 'Fixed' },
            ],
          },
        ],
        minRows: 1,
        maxRows: 200,
      },
    ],
    preview: ['title', 'changes[].summary'],
  },
  'interactive-html': {
    title: 'Interactive artifact',
    fields: [
      { path: ['title'], label: 'Title', kind: 'text', required: true },
      { path: ['description'], label: 'Description', kind: 'textarea' },
    ],
    rows: [],
    preview: [],
    note: 'Artifact identity and version are immutable; edit metadata only.',
  },
}

export function getBlockCard(blockType: string): RichdocBlockCard | null {
  return RICHDOC_BLOCK_CARDS[blockType] ?? null
}

export interface RichdocAttrField {
  attr: string
  label: string
  kind: RichdocFieldKind
  required?: boolean
  options?: ReadonlyArray<{ value: string; label: string }>
  min?: number
  urlKind?: 'link' | 'media'
}

export interface RichdocAttrForm {
  title: string
  fields: RichdocAttrField[]
}

/**
 * Block-settings forms operate on native node attrs (not block data), so
 * stock blocks and scalar atoms stay editable without a NodeView each.
 */
export const RICHDOC_ATTR_FORMS: Record<string, RichdocAttrForm> = {
  blockquote: {
    title: 'Quote settings',
    fields: [{ attr: 'attribution', label: 'Attribution', kind: 'text' }],
  },
  codeBlock: {
    title: 'Code settings',
    fields: [
      { attr: 'language', label: 'Language', kind: 'text' },
      { attr: 'filename', label: 'Filename', kind: 'text' },
    ],
  },
  orderedList: {
    title: 'Numbered list settings',
    fields: [{ attr: 'start', label: 'Start at', kind: 'number', min: 1 }],
  },
  image: {
    title: 'Image settings',
    fields: [
      {
        attr: 'src',
        label: 'Image URL',
        kind: 'url',
        required: true,
        urlKind: 'media',
      },
      { attr: 'alt', label: 'Alt text', kind: 'text', required: true },
      { attr: 'width', label: 'Width', kind: 'number', min: 1 },
      { attr: 'height', label: 'Height', kind: 'number', min: 1 },
    ],
  },
  richdocAttachment: {
    title: 'Attachment settings',
    fields: [
      {
        attr: 'url',
        label: 'File URL',
        kind: 'url',
        required: true,
        urlKind: 'media',
      },
      { attr: 'filename', label: 'Filename', kind: 'text', required: true },
      { attr: 'byteSize', label: 'Size in bytes', kind: 'number', min: 0 },
      { attr: 'mimeType', label: 'MIME type', kind: 'text' },
    ],
  },
  richdocBookmark: {
    title: 'Bookmark settings',
    fields: [
      {
        attr: 'url',
        label: 'URL',
        kind: 'url',
        required: true,
        urlKind: 'link',
      },
      { attr: 'title', label: 'Title', kind: 'text' },
      { attr: 'description', label: 'Description', kind: 'textarea' },
      { attr: 'siteName', label: 'Site name', kind: 'text' },
    ],
  },
  richdocCodeReference: {
    title: 'Code reference settings',
    fields: [
      { attr: 'repository', label: 'Repository', kind: 'text' },
      { attr: 'ref', label: 'Branch or tag', kind: 'text' },
      { attr: 'path', label: 'Path', kind: 'text', required: true },
      { attr: 'startLine', label: 'Start line', kind: 'number', min: 1 },
      { attr: 'endLine', label: 'End line', kind: 'number', min: 1 },
      { attr: 'symbol', label: 'Symbol', kind: 'text' },
      {
        attr: 'fallbackTitle',
        label: 'Fallback title',
        kind: 'text',
        required: true,
      },
      { attr: 'snippet', label: 'Snippet', kind: 'code' },
    ],
  },
  richdocFileReference: {
    title: 'File reference settings',
    fields: [
      { attr: 'path', label: 'Path', kind: 'text', required: true },
      { attr: 'symbol', label: 'Symbol', kind: 'text' },
      {
        attr: 'fallbackTitle',
        label: 'Fallback title',
        kind: 'text',
        required: true,
      },
      { attr: 'snippet', label: 'Snippet', kind: 'code' },
    ],
  },
}

export function getAttrForm(nodeType: string): RichdocAttrForm | null {
  return RICHDOC_ATTR_FORMS[nodeType] ?? null
}

/** Read a scalar at a path; returns undefined for objects/arrays. */
export function readScalar(
  data: Record<string, unknown>,
  path: string[]
): string | number | undefined {
  let current: unknown = data
  for (const key of path) {
    if (typeof current !== 'object' || current === null) return undefined
    current = (current as Record<string, unknown>)[key]
  }
  return typeof current === 'string' || typeof current === 'number'
    ? current
    : undefined
}

/** Immutable set at a path; empty strings delete optional keys. */
export function writeScalar(
  data: Record<string, unknown>,
  path: string[],
  value: string | number | undefined,
  required: boolean
): Record<string, unknown> {
  const clone = JSON.parse(JSON.stringify(data)) as Record<string, unknown>
  let current = clone
  for (let index = 0; index < path.length - 1; index += 1) {
    const key = path[index] as string
    const next = current[key]
    if (typeof next !== 'object' || next === null) current[key] = {}
    current = current[key] as Record<string, unknown>
  }
  const leaf = path[path.length - 1] as string
  if (value === undefined || (!required && value === '')) {
    delete current[leaf]
  } else {
    current[leaf] = value
  }
  return clone
}

/** Collect richtext fragments at preview paths for read-only rendering. */
export function collectPreviews(
  blockType: string,
  data: Record<string, unknown>
): { label: string; content: RichDocRichText }[] {
  const out: { label: string; content: RichDocRichText }[] = []
  const push = (label: string, value: unknown) => {
    if (Array.isArray(value) && value.length > 0) {
      out.push({ label, content: value as RichDocRichText })
    }
  }
  switch (blockType) {
    case 'decision':
    case 'risk':
      push('Title', data.title)
      push('Content', data.content)
      push('Mitigation', data.mitigation)
      return out
    case 'acceptance-criteria':
    case 'verification':
      for (const [index, item] of (asRows(data.items) ?? []).entries()) {
        push(`Item ${index + 1}`, item.content)
      }
      return out
    case 'timeline':
      push('Title', data.title)
      for (const [index, entry] of (asRows(data.entries) ?? []).entries()) {
        push(`Entry ${index + 1}`, entry.label)
      }
      return out
    case 'architecture':
      push('Title', data.title)
      push('Summary', data.summary)
      return out
    case 'comparison':
      push('Title', data.title)
      for (const [index, column] of (asRows(data.columns) ?? []).entries()) {
        push(`Column ${index + 1}`, column.heading)
        for (const [itemIndex, item] of (
          (column.items as unknown[] | undefined) ?? []
        ).entries()) {
          push(`Column ${index + 1} · ${itemIndex + 1}`, item)
        }
      }
      return out
    case 'before-after':
      push('Title', data.title)
      push(
        'Before',
        (data.before as Record<string, unknown> | undefined)?.content
      )
      push(
        'After',
        (data.after as Record<string, unknown> | undefined)?.content
      )
      return out
    case 'implementation-sequence':
      push('Title', data.title)
      for (const [index, step] of (asRows(data.steps) ?? []).entries()) {
        push(`Step ${index + 1}`, step.label)
        push(`Step ${index + 1} detail`, step.detail)
      }
      return out
    case 'api-sample':
    case 'ui-mockup':
      push('Title', data.title)
      push('Description', data.description)
      return out
    case 'change-summary':
      push('Title', data.title)
      for (const [index, change] of (asRows(data.changes) ?? []).entries()) {
        push(`Change ${index + 1}`, change.summary)
      }
      return out
    case 'mermaid':
      push('Title', data.title)
      push('Description', data.description)
      return out
    case 'callout':
      push('Title', data.title)
      return out
    case 'table':
    case 'image':
      push('Caption', data.caption)
      return out
    default:
      return out
  }
}

function asRows(value: unknown): Record<string, unknown>[] | null {
  if (!Array.isArray(value)) return null
  return value.filter(
    (entry): entry is Record<string, unknown> =>
      typeof entry === 'object' && entry !== null
  )
}
