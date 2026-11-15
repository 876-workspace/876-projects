import {
  DOCS_TEMPLATES,
  type DocsPageDetail,
  type DocsSection,
  type DocsUnitKind,
} from '@876/projects/contracts'

import {
  codeExamplesFromFields,
  inferUnitKind,
  isCallableUnitKind,
  isObjectUnitKind,
  parseFieldsMarkdown,
  type DocsCodeExample,
  type DocsUnitMeta,
} from './docs-units.js'

/** One titled block of a page: the fields placed in it, then its prose. */
export type DocsViewBlock = {
  id: string
  title: string
  /** Non-empty stored fields whose template section is this block. */
  fields: Record<string, unknown>
  prose: DocsSection | null
}

export type DocsPageView = {
  kind: DocsUnitKind | null
  blocks: DocsViewBlock[]
  /** Sections the template does not name, in stored order. */
  extras: DocsSection[]
  examples: DocsCodeExample[]
}

export type DocsTocEntry = { id: string; title: string }

const PLACEHOLDER_WORDS = 12

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

/** `''`, `[]`, `{}`, `null` and `undefined` carry nothing to show. */
export function isEmptyDocsValue(value: unknown): boolean {
  if (value === null || value === undefined) return true
  if (typeof value === 'string') return value.trim() === ''
  if (Array.isArray(value)) return value.length === 0
  if (isRecord(value)) return Object.keys(value).length === 0
  return false
}

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function textOf(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value)
  if (Array.isArray(value)) return value.map(textOf).join(' ')
  if (isRecord(value)) return Object.values(value).map(textOf).join(' ')
  return ''
}

/** Prose that says nothing: blank, `{}`, or a short pointer such as "See fields." */
export function isPlaceholderProse(markdown: string | null): boolean {
  const text = (markdown ?? '').trim()
  if (text === '' || text === '{}') return true
  return text.startsWith('See ') && text.split(/\s+/).length < PLACEHOLDER_WORDS
}

function sectionHasContent(section: DocsSection): boolean {
  return !!section.generated || !isPlaceholderProse(section.bodyMarkdown)
}

function titleKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z]/g, '')
}

function slug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/** Stored fields of a page, with the legacy endpoint `scopes` shown as permissions. */
export function docsStoredFields(
  detail: DocsPageDetail,
  unit: DocsUnitMeta | null | undefined
): { fields: Record<string, unknown>; kind: DocsUnitKind | null } {
  const section = detail.sections.find((entry) => entry.key === 'fields')
  const parsed = section?.bodyMarkdown
    ? parseFieldsMarkdown(section.bodyMarkdown)
    : null
  const fields = parsed?.ok ? { ...parsed.fields } : {}
  const kind = unit?.kind ?? (parsed?.ok ? inferUnitKind(fields) : null)
  if (kind === 'endpoint' && 'scopes' in fields) {
    if (!('permissions' in fields)) fields.permissions = fields.scopes
    delete fields.scopes
  }
  return { fields, kind }
}

const CALLABLE_RIGHT_COLUMN_FIELDS = new Set([
  'method',
  'path',
  'signature',
  'usage',
  'example',
  'examples',
  'response',
  'responseExample',
])

const OBJECT_RIGHT_COLUMN_FIELDS = new Set([
  'example',
  'examples',
  'objectExample',
])

/**
 * The page as a reader sees it: one block per template section in template
 * order (fields first, then prose), minus placeholders, repeats and empty
 * blocks; then the sections the template does not name. An archived page has
 * no view.
 */
export function buildDocsPageView(
  detail: DocsPageDetail,
  unit: DocsUnitMeta | null | undefined
): DocsPageView {
  if (detail.page.lifecycle === 'archived')
    return { kind: null, blocks: [], extras: [], examples: [] }
  const { fields, kind } = docsStoredFields(detail, unit)
  const examples = codeExamplesFromFields(kind, fields)
  const rightFields =
    examples.length > 0 && isCallableUnitKind(kind)
      ? CALLABLE_RIGHT_COLUMN_FIELDS
      : examples.length > 0 && isObjectUnitKind(kind)
        ? OBJECT_RIGHT_COLUMN_FIELDS
        : null
  const prose = detail.sections.filter((section) => section.key !== 'fields')
  const used = new Set<string>()
  const blocks: DocsViewBlock[] = []
  if (kind) {
    const template = DOCS_TEMPLATES[kind]
    const templateSections =
      kind === 'sdk-resource' && !isEmptyDocsValue(fields.relations)
        ? ['Overview', 'The object', 'Relations', 'Methods']
        : kind === 'data-model' && !isEmptyDocsValue(fields.methods)
          ? ['Fields', 'Relations', 'Methods', 'Indexes', 'Constraints']
          : template.sections
    const hasPurpose = template.fields.some((field) => field.name === 'purpose')
    const sections = [
      ...(hasPurpose ? ['In plain words'] : []),
      ...templateSections.filter(
        (title) => !hasPurpose || title !== 'In plain words'
      ),
    ].flatMap((title) =>
      kind === 'feature' && title === 'Rules'
        ? ['The rules it follows', 'What it is built on']
        : [title]
    )
    for (const title of sections) {
      const blockFields: Record<string, unknown> = {}
      if (
        kind === 'data-model' &&
        title === 'Fields' &&
        !isEmptyDocsValue(fields.description)
      ) {
        blockFields.description = fields.description
      }
      for (const field of template.fields) {
        if (rightFields?.has(field.name)) continue
        const section =
          hasPurpose && field.name === 'purpose'
            ? 'In plain words'
            : kind === 'feature' && field.name === 'dependsOn'
              ? 'What it is built on'
              : kind === 'feature' && field.section === 'Rules'
                ? 'The rules it follows'
                : field.section
        if (section === title && !isEmptyDocsValue(fields[field.name]))
          blockFields[field.name] = fields[field.name]
      }
      if (
        kind === 'sdk-resource' &&
        title === 'Relations' &&
        !isEmptyDocsValue(fields.relations)
      ) {
        blockFields.relations = fields.relations
      }
      if (
        kind === 'data-model' &&
        title === 'Methods' &&
        !isEmptyDocsValue(fields.methods)
      ) {
        blockFields.methods = fields.methods
      }
      const match = prose.find(
        (section) =>
          !used.has(section.id) &&
          (titleKey(section.title) === titleKey(title) ||
            (kind === 'feature' &&
              title === 'The rules it follows' &&
              section.title === 'Rules'))
      )
      if (match) used.add(match.id)
      const fieldText = Object.values(blockFields).map((value) =>
        normalizeText(textOf(value))
      )
      const text = normalizeText(match?.bodyMarkdown ?? '')
      const keepProse =
        !!match &&
        sectionHasContent(match) &&
        (!!match.generated ||
          !fieldText.some((entry) => entry === text || entry.includes(text)))
      if (Object.keys(blockFields).length === 0 && !keepProse) continue
      blocks.push({
        id: match && keepProse ? match.key : slug(title),
        title,
        fields: blockFields,
        prose: keepProse ? match! : null,
      })
    }
  }
  const extras = prose.filter(
    (section) => !used.has(section.id) && sectionHasContent(section)
  )
  return {
    kind,
    blocks,
    extras,
    examples,
  }
}

export function docsPageTocEntries(
  detail: DocsPageDetail,
  unit: DocsUnitMeta | null | undefined
): DocsTocEntry[] {
  const view = buildDocsPageView(detail, unit)
  return [
    ...view.blocks.map((block) => ({ id: block.id, title: block.title })),
    ...view.extras.map((section) => ({
      id: section.key,
      title: section.title,
    })),
  ]
}

/**
 * A page is hidden from readers when it is a stub, has no published revision,
 * is archived, or the reader view of it is empty. A page without a unit keeps
 * its summary as content.
 */
export function isDocsPageHidden(
  detail: DocsPageDetail,
  unit: DocsUnitMeta | null | undefined
): boolean {
  if (unit?.status === 'stub' || detail.page.lifecycle === 'archived')
    return true
  if (!detail.page.publishedRevisionId) return true
  const view = buildDocsPageView(detail, unit)
  if (
    view.blocks.length > 0 ||
    view.extras.length > 0 ||
    view.examples.length > 0
  )
    return false
  return unit ? true : !detail.page.summary
}
