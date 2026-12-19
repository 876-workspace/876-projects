import type { DocsContractCoverage } from './types/docs-contract-coverage.js'
import type { DocsErrorReferenceEntry } from './types/docs-contract-coverage.js'
import type {
  DocsPublicationDetail,
  DocsPublicationList,
  DocsPublicationPageNode,
} from './types/docs-publications.js'
import type { DocsEntityReference } from './types/docs-references.js'
import type { DocsSearchResultList } from './types/docs.js'

/**
 * Plain-text answers for reference reads (Phase 13), shared by the CLI and
 * MCP so both return the same bounded shape: a list gives titles and keys
 * only, and a single read gives one contract with its links.
 */

/** Reference kinds a reader asks for, and the publication kind each reads. */
export const DOCS_REFERENCE_KINDS = {
  api: 'api-reference',
  sdk: 'sdk-reference',
  error: 'error-reference',
} as const
export type DocsReferenceKind = keyof typeof DOCS_REFERENCE_KINDS

/** The most body text one reference read returns. */
export const DOCS_REFERENCE_TEXT_LIMIT = 6000

export type DocsReferenceIndexEntry = {
  title: string
  pageKey: string
  entityKey: string | null
  depth: number
}

/** The page tree of a publication as titles and keys, nothing else. */
export function referenceIndexEntries(
  detail: DocsPublicationDetail
): DocsReferenceIndexEntry[] {
  const walk = (
    nodes: readonly DocsPublicationPageNode[],
    depth: number
  ): DocsReferenceIndexEntry[] =>
    nodes.flatMap((node) => [
      {
        title: node.title,
        pageKey: node.key,
        entityKey: node.unitKey ?? null,
        depth,
      },
      ...walk(node.children, depth + 1),
    ])
  return walk(detail.pages, 0)
}

/** The first publication of a reference kind, or null when none exists. */
export function findReferencePublication(
  list: DocsPublicationList,
  kind: DocsReferenceKind
) {
  return (
    list.data.find(
      (publication) => publication.kind === DOCS_REFERENCE_KINDS[kind]
    ) ?? null
  )
}

export function formatPublicationIndex(list: DocsPublicationList): string {
  if (list.data.length === 0) return 'No documentation publications yet.'
  return [
    `${list.data.length} publications:`,
    ...list.data.map(
      (publication) =>
        `${publication.slug} (${publication.kind}): ${publication.title}, ${publication.pageCount} pages`
    ),
  ].join('\n')
}

export function formatReferenceIndex(detail: DocsPublicationDetail): string {
  const entries = referenceIndexEntries(detail)
  return [
    `${detail.title} (${detail.kind}): ${entries.length} pages.`,
    ...entries.map(
      (entry) =>
        `${'  '.repeat(entry.depth)}- ${entry.title} (${entry.entityKey ?? entry.pageKey})`
    ),
  ].join('\n')
}

function clip(text: string, limit: number): string {
  return text.length <= limit
    ? text
    : `${text.slice(0, limit).trimEnd()}\n[cut at ${limit} characters]`
}

/** One endpoint, method, type or error with its page text and links. */
export function formatEntityReference(
  reference: DocsEntityReference,
  limit = DOCS_REFERENCE_TEXT_LIMIT
): string {
  const lines = [
    `${reference.name} (${reference.kind}, ${reference.state}) in ${reference.publication}`,
    `Entity: ${reference.entityKey}`,
  ]
  if (reference.pageKey) lines.push(`Page: ${reference.pageKey}`)
  else lines.push('No page is written for it yet.')
  const page = reference.page
  if (page) {
    if (page.page.summary) lines.push('', page.page.summary)
    const sdk = page.sdk
    if (sdk?.kind === 'sdk-method' && sdk.signature)
      lines.push('', `Signature: ${sdk.signature}`)
    const body = page.sections
      .filter((section) => section.bodyMarkdown?.trim())
      .map((section) => `## ${section.title}\n${section.bodyMarkdown!.trim()}`)
      .join('\n\n')
    if (body) lines.push('', clip(body, limit))
    const contract = page.contract
    if (contract?.raises.length)
      lines.push(
        '',
        'Raises:',
        ...contract.raises.map(
          (raise) =>
            `- ${raise.code}${raise.status === null ? '' : ` (${raise.status})`}`
        )
      )
    if (contract?.sdkMethods.length)
      lines.push(
        '',
        'SDK methods:',
        ...contract.sdkMethods.map((m) => `- ${m.name} (${m.key})`)
      )
  }
  if (reference.error) lines.push('', formatErrorEntry(reference.error))
  return lines.join('\n')
}

/** One error code: what it means and where it is raised. */
export function formatErrorEntry(entry: DocsErrorReferenceEntry): string {
  const head = [
    entry.code,
    entry.status === null ? null : String(entry.status),
    entry.service,
  ]
    .filter(Boolean)
    .join(' · ')
  const lines = [head]
  if (entry.message) lines.push(`Message: ${entry.message}`)
  if (entry.retryable !== null)
    lines.push(`Retryable: ${entry.retryable ? 'yes' : 'no'}`)
  const annotation = entry.annotation
  if (annotation?.meaning) lines.push(`Meaning: ${annotation.meaning}`)
  if (annotation?.trigger) lines.push(`Trigger: ${annotation.trigger}`)
  if (annotation?.recovery) lines.push(`Recovery: ${annotation.recovery}`)
  if (entry.endpoints.length)
    lines.push(
      'Raised by:',
      ...entry.endpoints.map(
        (endpoint) =>
          `- ${[endpoint.method, endpoint.path].filter(Boolean).join(' ') || endpoint.entityKey}${endpoint.pageKey ? ` (${endpoint.pageKey})` : ''}`
      )
    )
  if (entry.sdkMethods.length)
    lines.push(
      'SDK methods:',
      ...entry.sdkMethods.map(
        (method) =>
          `- ${method.name}${method.pageKey ? ` (${method.pageKey})` : ''}`
      )
    )
  return lines.join('\n')
}

/** Error codes as one line each: code, status and coverage state. */
export function formatErrorIndex(
  entries: readonly DocsErrorReferenceEntry[]
): string {
  if (entries.length === 0) return 'No error codes discovered yet.'
  return [
    `${entries.length} error codes:`,
    ...entries.map(
      (entry) =>
        `- ${entry.code}${entry.status === null ? '' : ` (${entry.status})`}: ${entry.state}`
    ),
  ].join('\n')
}

/** Coverage counts by publication, without the entries. */
export function formatContractCoverage(coverage: DocsContractCoverage): string {
  const counts = (value: DocsContractCoverage['totals']) =>
    Object.entries(value)
      .filter(([, count]) => count > 0)
      .map(([state, count]) => `${count} ${state}`)
      .join(', ') || 'nothing discovered'
  return [
    `Contract coverage: ${counts(coverage.totals)}.`,
    ...coverage.byPublication.map(
      (row) => `- ${row.publication}: ${counts(row.counts)}`
    ),
  ].join('\n')
}

export function formatSearchResults(results: DocsSearchResultList): string {
  if (results.items.length === 0) return 'No pages match.'
  return [
    `${results.items.length} matches:`,
    ...results.items.map(
      (item) =>
        `- ${item.pageTitle}${item.sectionTitle ? ` › ${item.sectionTitle}` : ''} (${item.pageKey})`
    ),
  ].join('\n')
}
