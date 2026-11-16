import { DOCS_TEMPLATES, type DocsPageDetail } from '@876/projects/contracts'

import {
  buildDocsPageView,
  isEmptyDocsValue,
  type DocsViewBlock,
} from './docs-page-view.js'
import {
  humanizeFieldName,
  templateColumns,
  type DocsUnitMeta,
} from './docs-units.js'

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function scalarText(value: unknown): string {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'string' || typeof value === 'number')
    return String(value)
  return JSON.stringify(value)
}

function cell(value: unknown): string {
  if (isEmptyDocsValue(value)) return ''
  return scalarText(value).replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>')
}

function table(rows: Record<string, unknown>[], declared: string[]): string {
  const columns = [...declared]
  for (const row of rows)
    for (const key of Object.keys(row))
      if (!columns.includes(key)) columns.push(key)
  return [
    `| ${columns.map(humanizeFieldName).join(' | ')} |`,
    `| ${columns.map(() => '---').join(' | ')} |`,
    ...rows.map((row) => `| ${columns.map((c) => cell(row[c])).join(' | ')} |`),
  ].join('\n')
}

function isInline(name: string, value: unknown): boolean {
  return (
    !Array.isArray(value) &&
    !isRecord(value) &&
    (String(value).length < 80 || name === 'path' || name === 'method')
  )
}

function fieldMarkdown(
  name: string,
  value: unknown,
  type: string | undefined
): string {
  const label = humanizeFieldName(name)
  if (Array.isArray(value)) {
    if (value.every(isRecord))
      return `### ${label}\n\n${table(value as Record<string, unknown>[], templateColumns(type) ?? [])}`
    return `### ${label}\n\n${value.map((item) => `- ${scalarText(item)}`).join('\n')}`
  }
  if (isRecord(value))
    return `### ${label}\n\n${Object.entries(value)
      .map(
        ([key, entry]) => `- ${humanizeFieldName(key)}: ${scalarText(entry)}`
      )
      .join('\n')}`
  return `### ${label}\n\n${scalarText(value)}`
}

function blockFieldsMarkdown(
  block: DocsViewBlock,
  kind: ReturnType<typeof buildDocsPageView>['kind']
): string[] {
  const order = kind ? DOCS_TEMPLATES[kind].fields : []
  const names = order
    .map((field) => field.name)
    .filter((name) => name in block.fields)
  const inline = names.filter((name) => isInline(name, block.fields[name]))
  const parts: string[] = []
  if (inline.length > 0)
    parts.push(
      inline
        .map(
          (name) =>
            `- ${humanizeFieldName(name)}: ${scalarText(block.fields[name])}`
        )
        .join('\n')
    )
  for (const name of names.filter((name) => !inline.includes(name)))
    parts.push(
      fieldMarkdown(
        name,
        block.fields[name],
        order.find((field) => field.name === name)?.type
      )
    )
  return parts
}

/**
 * The page as Markdown, built from the same view the reader renders:
 * `# title`, the summary, then one `##` per block with its fields and prose.
 */
export function docsPageMarkdown(
  detail: DocsPageDetail,
  unit: DocsUnitMeta | null | undefined
): string {
  const view = buildDocsPageView(detail, unit)
  const parts = [`# ${detail.page.title}`]
  if (detail.page.summary) parts.push(detail.page.summary)
  if (view.lede) {
    const lede = [
      ...view.lede.operations.map(
        (operation) => `\`${operation.method} ${operation.path}\``
      ),
      view.lede.auth,
      view.lede.dataScope,
    ].filter((line): line is string => !!line)
    if (lede.length) parts.push(lede.join('\n\n'))
  }
  for (const block of view.blocks) {
    parts.push(`## ${block.title}`)
    parts.push(...blockFieldsMarkdown(block, view.kind))
    if (block.prose?.bodyMarkdown) parts.push(block.prose.bodyMarkdown.trim())
  }
  for (const section of [...view.extras, ...view.superseded]) {
    if (!section.bodyMarkdown) continue
    parts.push(`## ${section.title}`, section.bodyMarkdown.trim())
  }
  return `${parts.join('\n\n')}\n`
}
