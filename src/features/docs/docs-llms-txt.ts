import {
  DOCS_SET_KEYS,
  type DocsCatalog,
  type DocsSetKey,
  type DocsSetMenu,
} from '@876/projects/contracts'

import { docsMarkdownHref } from './docs-markdown.js'

/**
 * Default UTF-8 byte ceiling for `llms.txt` (strictly under the 30 KB budget
 * in spec §7).
 */
export const DOCS_LLMS_TXT_MAX_BYTES = 30_000

const TRUNCATION_NOTE =
  '> Additional documentation pages omitted to stay within the llms.txt size limit.'

const LOCAL_HOSTNAME_RE =
  /^(?:localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[?::1\]?|.*\.local)$/i

const utf8Encoder = new TextEncoder()

function utf8Bytes(text: string): number {
  return utf8Encoder.encode(text).byteLength
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function compareNameAndKey(
  a: { name: string; key: string },
  b: { name: string; key: string }
): number {
  return a.name.localeCompare(b.name) || compareText(a.key, b.key)
}

function setOrderIndex(key: DocsSetKey): number {
  const index = DOCS_SET_KEYS.indexOf(key)
  return index === -1 ? DOCS_SET_KEYS.length : index
}

function singleLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function escapeLinkTitle(title: string): string {
  return singleLine(title).replace(/\[/g, '\\[').replace(/\]/g, '\\]')
}

/**
 * Extracts a safe public origin (`https://...` or non-local `http://...`) from
 * an incoming Request or origin string. Loopback / local hostnames return
 * `null` so `llms.txt` never leaks `localhost` URLs (D08).
 */
export function resolvePublicLlmsOrigin(
  input: Request | string | null | undefined
): string | null {
  if (!input) return null
  const raw = typeof input === 'string' ? input.trim() : input.url
  if (!raw) return null
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    if (LOCAL_HOSTNAME_RE.test(url.hostname)) return null
    return `${url.protocol}//${url.host}`
  } catch {
    return null
  }
}

export type DocsLlmsTxtInput = {
  projectId: string
  catalog: DocsCatalog
  /**
   * Menus returned by `projects.docs.setMenu(...)` for the project's sets and
   * product sets. Ordering is normalized deterministically regardless of input
   * array order.
   */
  menus: readonly DocsSetMenu[]
  /**
   * Optional public origin to qualify canonical `.md` links. Localhost origins
   * are ignored automatically (emits path-absolute `/api/projects/...md`).
   */
  origin?: string | null
  /**
   * Page keys the caller may export (`isDocsPageExportable`). Entries whose
   * key is absent are skipped (fail closed).
   */
  allowedPageKeys: ReadonlySet<string>
  /** Page title/summary used for the synthetic Overview entries. */
  pageInfo?: ReadonlyMap<string, { title: string; summary: string | null }>
  /** Maximum UTF-8 byte budget (defaults to `DOCS_LLMS_TXT_MAX_BYTES`). */
  maxBytes?: number
}

type LlmsEntry = {
  pageKey: string
  title: string
  summary: string | null
}

type LlmsSection = {
  headingLevel: 2 | 3
  title: string
  entries: LlmsEntry[]
}

type LlmsProductBlock = {
  heading: string
  summary: string | null
  sections: LlmsSection[]
}

function menuLookupKey(productKey: string | null, setKey: DocsSetKey): string {
  return `${productKey ?? '__project__'}::${setKey}`
}

function collectMenuEntries(
  menu: DocsSetMenu | undefined,
  seenPageKeys: Set<string>,
  allowedPageKeys: ReadonlySet<string>
): LlmsEntry[] {
  if (!menu) return []
  // Prefer a page-level entry (`anchor === null`) when multiple anchors share
  // the same pageKey, while preserving first-seen reading order.
  const pageLevelByKey = new Map<
    string,
    DocsSetMenu['groups'][number]['items'][number]
  >()
  for (const group of menu.groups) {
    for (const item of group.items) {
      if (item.archivedAt != null) continue
      if (!allowedPageKeys.has(item.pageKey)) continue
      if (item.anchor === null && !pageLevelByKey.has(item.pageKey)) {
        pageLevelByKey.set(item.pageKey, item)
      }
    }
  }

  const entries: LlmsEntry[] = []
  for (const group of menu.groups) {
    for (const item of group.items) {
      if (item.archivedAt != null) continue
      if (!allowedPageKeys.has(item.pageKey)) continue
      if (seenPageKeys.has(item.pageKey)) continue
      seenPageKeys.add(item.pageKey)
      const canonical = pageLevelByKey.get(item.pageKey) ?? item
      const title = singleLine(canonical.title || canonical.label || item.pageKey)
      const summary = canonical.summary ? singleLine(canonical.summary) : null
      entries.push({
        pageKey: item.pageKey,
        title: title || item.pageKey,
        summary: summary || null,
      })
    }
  }
  return entries
}

function formatBullet(
  projectId: string,
  entry: LlmsEntry,
  origin: string | null
): string {
  const href = docsMarkdownHref(projectId, entry.pageKey, origin)
  const title = escapeLinkTitle(entry.title)
  return entry.summary
    ? `- [${title}](${href}): ${entry.summary}`
    : `- [${title}](${href})`
}

/**
 * Builds the deterministic per-project `llms.txt` index (spec §2, §5.4, §7):
 * - H1 project title + optional description blockquote
 * - Upfront AI agent directives
 * - Per-section bullets `- [Title](<canonical .md url>): summary`
 * - Excludes archived entries, deduplicates multi-anchor pages, sorts
 *   deterministically, and stays within `maxBytes` (<30 KB default).
 */
export function buildDocsLlmsTxt({
  projectId,
  catalog,
  menus,
  origin,
  allowedPageKeys,
  pageInfo,
  maxBytes = DOCS_LLMS_TXT_MAX_BYTES,
}: DocsLlmsTxtInput): string {
  const safeOrigin = resolvePublicLlmsOrigin(origin)
  const menuMap = new Map<string, DocsSetMenu>()
  for (const menu of menus) {
    menuMap.set(menuLookupKey(menu.product?.key ?? null, menu.set.key), menu)
  }

  const seenPageKeys = new Set<string>()
  const projectSections: LlmsSection[] = []

  const sortedProjectSets = [...catalog.projectSets].sort(
    (a, b) => setOrderIndex(a.key) - setOrderIndex(b.key) || compareText(a.key, b.key)
  )
  for (const set of sortedProjectSets) {
    const entries = collectMenuEntries(
      menuMap.get(menuLookupKey(null, set.key)),
      seenPageKeys,
      allowedPageKeys
    )
    if (entries.length > 0) {
      projectSections.push({
        headingLevel: 2,
        title: singleLine(set.label),
        entries,
      })
    }
  }

  if (
    catalog.projectOverviewPageKey &&
    allowedPageKeys.has(catalog.projectOverviewPageKey) &&
    !seenPageKeys.has(catalog.projectOverviewPageKey)
  ) {
    seenPageKeys.add(catalog.projectOverviewPageKey)
    projectSections.unshift({
      headingLevel: 2,
      title: 'Overview',
      entries: [
        {
          pageKey: catalog.projectOverviewPageKey,
          title: singleLine(
            pageInfo?.get(catalog.projectOverviewPageKey)?.title ||
              `${catalog.project.name} overview`
          ),
          summary: pageInfo
            ? singleLine(
                pageInfo.get(catalog.projectOverviewPageKey)?.summary ?? ''
              ) || null
            : catalog.project.description
              ? singleLine(catalog.project.description)
              : null,
        },
      ],
    })
  }

  const productBlocks: LlmsProductBlock[] = []
  const sortedProducts = [...catalog.products].sort(compareNameAndKey)
  for (const product of sortedProducts) {
    const sections: LlmsSection[] = []
    const sortedSets = [...product.sets].sort(
      (a, b) =>
        setOrderIndex(a.key) - setOrderIndex(b.key) || compareText(a.key, b.key)
    )
    for (const set of sortedSets) {
      const entries = collectMenuEntries(
        menuMap.get(menuLookupKey(product.key, set.key)),
        seenPageKeys,
        allowedPageKeys
      )
      if (entries.length > 0) {
        sections.push({
          headingLevel: 3,
          title: singleLine(set.label),
          entries,
        })
      }
    }
    if (
      product.overviewPageKey &&
      allowedPageKeys.has(product.overviewPageKey) &&
      !seenPageKeys.has(product.overviewPageKey)
    ) {
      seenPageKeys.add(product.overviewPageKey)
      sections.unshift({
        headingLevel: 3,
        title: 'Overview',
        entries: [
          {
            pageKey: product.overviewPageKey,
            title: singleLine(
              pageInfo?.get(product.overviewPageKey)?.title ||
                `${product.name} overview`
            ),
            summary: pageInfo
              ? singleLine(pageInfo.get(product.overviewPageKey)?.summary ?? '') ||
                null
              : product.summary
                ? singleLine(product.summary)
                : null,
          },
        ],
      })
    }
    if (sections.length > 0) {
      productBlocks.push({
        heading: singleLine(product.name),
        summary: product.summary ? singleLine(product.summary) : null,
        sections,
      })
    }
  }

  // Assemble document deterministically while enforcing the byte budget cleanly
  // on line/section boundaries.
  const headerLines = [`# ${singleLine(catalog.project.name)} Documentation`]
  if (catalog.project.description && singleLine(catalog.project.description)) {
    headerLines.push('', `> ${singleLine(catalog.project.description)}`)
  }
  headerLines.push(
    '',
    '## Directives for AI agents',
    '',
    '- Fetch the canonical `.md` links below for full, up-to-date documentation.',
    '- Do not fabricate undocumented endpoints, parameters, error codes, or flags.',
    '- Verify request schemas, authentication scopes, and return values against the linked Markdown pages.'
  )

  const reserveForFooter = utf8Bytes(`\n\n${TRUNCATION_NOTE}\n`)
  const budget = Math.max(0, maxBytes)

  let output = headerLines.join('\n')
  if (utf8Bytes(`${output}\n`) > budget) {
    // Extreme custom maxBytes smaller than header: truncate cleanly by lines.
    const kept: string[] = []
    for (const line of headerLines) {
      const candidate = kept.length === 0 ? line : `${kept.join('\n')}\n${line}`
      if (utf8Bytes(`${candidate}\n`) <= budget) {
        kept.push(line)
      } else {
        break
      }
    }
    return kept.length > 0 ? `${kept.join('\n')}\n` : ''
  }

  let truncated = false

  const appendSection = (
    section: LlmsSection,
    pendingHeader?: string
  ): boolean => {
    const headingPrefix = '#'.repeat(section.headingLevel)
    const sectionHeader = `${headingPrefix} ${section.title}`
    let wroteSectionHeader = false
    let wrotePending = !pendingHeader

    for (const entry of section.entries) {
      const bullet = formatBullet(projectId, entry, safeOrigin)
      const addition = wroteSectionHeader
        ? `\n${bullet}`
        : `\n\n${[
            ...(!wrotePending && pendingHeader ? [pendingHeader] : []),
            sectionHeader,
          ].join('\n\n')}\n\n${bullet}`

      const candidateBytes = utf8Bytes(`${output}${addition}\n`)
      if (candidateBytes + reserveForFooter > budget) {
        truncated = true
        return false
      }
      output += addition
      wrotePending = true
      wroteSectionHeader = true
    }
    return true
  }

  for (const section of projectSections) {
    if (!appendSection(section)) break
  }

  if (!truncated) {
    for (const product of productBlocks) {
      const productHeader = product.summary
        ? `## ${product.heading}\n\n> ${product.summary}`
        : `## ${product.heading}`
      let needsProductHeader = true
      for (const section of product.sections) {
        const ok = appendSection(
          section,
          needsProductHeader ? productHeader : undefined
        )
        if (ok) {
          needsProductHeader = false
        } else {
          break
        }
      }
      if (truncated) break
    }
  }

  if (truncated) {
    const withFooter = `${output}\n\n${TRUNCATION_NOTE}\n`
    if (utf8Bytes(withFooter) <= budget) {
      return withFooter
    }
  }

  return `${output}\n`
}
