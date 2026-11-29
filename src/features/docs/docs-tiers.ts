import {
  DOCS_TEMPLATES,
  type DocsFieldTier,
  type DocsPageDetail,
} from '@876/projects/contracts'
import { extractMarkdocLintSignals } from '@876/projects/docs-markdoc'
import { docsReadiness } from '@876/projects/docs-readiness'

import { buildDocsPageView, type DocsViewBlock } from './docs-page-view.js'
import { docsTrustLineText, docsVerifiedAt } from './docs-trust-text.js'
import { docsFieldTier, type DocsUnitMeta } from './docs-units.js'
import { containsMarkdocTags } from './markdoc/sanitize.js'

/**
 * The article by tier (D05). Reader blocks are the reading flow; `built` is
 * the closed "How it's built" block; maintainer-tier fields and sections are
 * not in the article at all. Tiers come only from the template, never from a
 * field's name.
 */
export type DocsTieredView = ReturnType<typeof buildDocsPageView> & {
  built: DocsViewBlock[]
}

/**
 * Prose that is code rather than reading: Zod schemas, raw access keys
 * (`module:`, `permission:`, `feature:`) and source file paths. Fenced code
 * blocks are examples and do not count. Such stored text is never rewritten
 * (D02); the section or sentence that holds it moves, whole, into How it's
 * built (D05). Structured fields keep their template tier.
 */
const CODE_LEVEL_TEXT = [
  /\bz\.[a-zA-Z]+\(/,
  /\b(?:module|permission|feature):[a-z]/i,
  /(?:^|[\s`(])[\w@.-]*\/[\w./@-]*\.(?:ts|tsx|js|jsx|mjs|cjs|prisma)\b/,
]

/** Whether stored prose reads as code and belongs in How it's built. */
export function isCodeLevelText(text: string | null | undefined): boolean {
  const raw = text ?? ''
  if (containsMarkdocTags(raw)) {
    const signals = extractMarkdocLintSignals(raw)
    const prose = [
      signals.readerProse,
      ...signals.strictProse.map((entry) => entry.text),
    ].join('\n')
    return CODE_LEVEL_TEXT.some((pattern) => pattern.test(prose))
  }
  const prose = raw.replace(/```[\s\S]*?```/g, '')
  return CODE_LEVEL_TEXT.some((pattern) => pattern.test(prose))
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** The tiers of the template fields a block's section holds. */
function sectionTiers(
  view: ReturnType<typeof buildDocsPageView>,
  block: DocsViewBlock
): DocsFieldTier[] {
  const { kind } = view
  const declared = kind
    ? DOCS_TEMPLATES[kind].fields
        .filter((field) => field.section === block.title)
        .map((field) => field.tier)
    : []
  return declared.length
    ? declared
    : Object.keys(block.fields).map((name) => docsFieldTier(kind, name))
}

export function buildDocsTieredView(
  detail: DocsPageDetail,
  unit: DocsUnitMeta | null | undefined
): DocsTieredView {
  const view = buildDocsPageView(detail, unit)
  const { kind } = view
  const summary = normalize(detail.page.summary ?? '')
  const blocks: DocsViewBlock[] = []
  const built: DocsViewBlock[] = []
  for (const block of view.blocks) {
    const tiers = sectionTiers(view, block)
    if (tiers.length > 0 && tiers.every((tier) => tier === 'maintainer'))
      continue
    const reader: Record<string, unknown> = {}
    const detailFields: Record<string, unknown> = {}
    for (const [name, value] of Object.entries(block.fields)) {
      const tier = docsFieldTier(kind, name)
      if (tier === 'reader') reader[name] = value
      else if (tier === 'detail') detailFields[name] = value
    }
    // The summary is the subtitle; a purpose that repeats it is not shown twice.
    if (
      summary &&
      typeof reader.purpose === 'string' &&
      normalize(reader.purpose) === summary
    )
      delete reader.purpose
    const wholeSectionIsBuilt =
      tiers.length > 0 && tiers.every((tier) => tier !== 'reader')
    if (wholeSectionIsBuilt) {
      if (Object.keys(detailFields).length > 0 || block.prose)
        built.push({ ...block, fields: detailFields })
      continue
    }
    // Reader prose that is code moves, whole, to How it's built.
    const builtProse =
      block.prose && isCodeLevelText(block.prose.bodyMarkdown)
        ? block.prose
        : null
    const readerProse = builtProse ? null : block.prose
    if (Object.keys(reader).length > 0 || readerProse)
      blocks.push({ ...block, fields: reader, prose: readerProse })
    if (Object.keys(detailFields).length > 0 || builtProse)
      built.push({
        id: `${block.id}-built`,
        title: block.title,
        fields: detailFields,
        prose: builtProse,
      })
  }
  const extras = view.extras.filter((section) => {
    if (!isCodeLevelText(section.bodyMarkdown)) return true
    built.push({
      id: `${section.key}-built`,
      title: section.title,
      fields: {},
      prose: section,
    })
    return false
  })
  // The endpoint's lede sentences, when they are code, move the same way.
  let lede = view.lede
  if (lede && (isCodeLevelText(lede.auth) || isCodeLevelText(lede.dataScope))) {
    const moved: Record<string, unknown> = {}
    if (isCodeLevelText(lede.auth)) moved.auth = lede.auth
    if (isCodeLevelText(lede.dataScope)) moved.dataScope = lede.dataScope
    lede = {
      ...lede,
      auth: 'auth' in moved ? null : lede.auth,
      dataScope: 'dataScope' in moved ? null : lede.dataScope,
    }
    const request = built.find((block) => block.id === 'request-built')
    if (request) request.fields = { ...moved, ...request.fields }
    else
      built.unshift({
        id: 'request-built',
        title: 'Request',
        fields: moved,
        prose: null,
      })
  }
  return { ...view, lede, blocks, extras, built }
}

/** "On this page": reader blocks and extra sections, in article order. */
export function docsTieredTocEntries(
  detail: DocsPageDetail,
  unit: DocsUnitMeta | null | undefined
): { id: string; title: string }[] {
  const view = buildDocsTieredView(detail, unit)
  return [
    ...view.blocks.map((block) => ({ id: block.id, title: block.title })),
    ...view.extras.map((section) => ({
      id: section.key,
      title: section.title,
    })),
  ]
}

export type DocsStatusDotTone = 'positive' | 'warning' | 'neutral'

/**
 * The maintainer's status dot (D04), from `docsReadiness`: grey while the page
 * awaits approval, green when it is current and checked against the code,
 * amber when it is out of date, not yet checked or incomplete. The text is
 * the trust line.
 */
export function docsStatusDot(
  detail: DocsPageDetail,
  unit: DocsUnitMeta | null | undefined,
  ruleStatus?: unknown
): { tone: DocsStatusDotTone; text: string } {
  const readiness = docsReadiness({
    unitStatus: unit?.status ?? null,
    hasPublishedContent: !!detail.page.publishedRevisionId,
    awaitingApproval: detail.approval.awaiting,
  })
  const status = unit?.status ?? 'draft'
  const tone: DocsStatusDotTone =
    readiness === 'awaiting-approval'
      ? 'neutral'
      : readiness === 'current' &&
          status === 'verified' &&
          !detail.incomplete &&
          !detail.sections.some((section) => section.possiblyStale)
        ? 'positive'
        : 'warning'
  const trust = docsTrustLineText({
    status,
    confidence: detail.sections.some(
      (section) => section.provenance?.origin === 'agent-inferred'
    )
      ? 'inferred'
      : 'observed',
    verifiedAt: docsVerifiedAt(detail),
    kind: unit?.kind ?? null,
    ruleStatus,
  })
  return {
    tone,
    text: [
      readiness === 'awaiting-approval' ? 'Awaiting approval' : null,
      trust,
      detail.incomplete ? 'Incomplete' : null,
    ]
      .filter(Boolean)
      .join(' · '),
  }
}
