import {
  DOCS_TEMPLATES,
  DOCS_UNIT_KINDS,
  type DocsFieldTier,
  type DocsNavPage,
  type DocsPageDetail,
  type DocsSection,
  type DocsUnitKind,
} from '@876/projects/contracts'

import { parseFieldsMarkdown } from './docs.catalog.js'

/**
 * Who a page detail read is for (D04, D05).
 *
 * - `maintainer`: people with `docs.maintain`, and agents or other service
 *   callers acting without a person. They receive every tier.
 * - `reader`: everyone else. Maintainer fields and every readiness, approval,
 *   confidence, staleness and open-question value are removed before the
 *   response leaves the API, so a hidden value is never sent to the browser.
 */
export type DocsReadScope = 'maintainer' | 'reader'

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function isUnitKind(value: unknown): value is DocsUnitKind {
  return (
    typeof value === 'string' &&
    (DOCS_UNIT_KINDS as readonly string[]).includes(value)
  )
}

function titleKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z]/g, '')
}

function tiersOf(kind: DocsUnitKind): Map<string, DocsFieldTier> {
  return new Map(
    DOCS_TEMPLATES[kind].fields.map((field) => [field.name, field.tier])
  )
}

/**
 * Field names that are maintainer-tier in at least one template and in no
 * template anything else. They are removed even from a page whose kind is
 * unknown, because their name alone says what they are.
 */
const MAINTAINER_ONLY_NAMES: ReadonlySet<string> = (() => {
  const maintainer = new Set<string>()
  const shown = new Set<string>()
  for (const kind of DOCS_UNIT_KINDS)
    for (const field of DOCS_TEMPLATES[kind].fields)
      (field.tier === 'maintainer' ? maintainer : shown).add(field.name)
  return new Set([...maintainer].filter((name) => !shown.has(name)))
})()

/** The kind a page's stored fields follow, or null for a page without a unit. */
export function docsPageKind(page: {
  unitKind?: string | null
}): DocsUnitKind | null {
  return isUnitKind(page.unitKind) ? page.unitKind : null
}

/** The stored fields without any maintainer-tier field. */
export function withoutMaintainerFields(
  kind: DocsUnitKind | null,
  fields: Record<string, unknown>
): Record<string, unknown> {
  const tiers = kind ? tiersOf(kind) : null
  return Object.fromEntries(
    Object.entries(fields).filter(([name]) =>
      tiers?.has(name)
        ? tiers.get(name) !== 'maintainer'
        : !MAINTAINER_ONLY_NAMES.has(name)
    )
  )
}

/**
 * Titles (as comparison keys) of template sections whose every field is
 * maintainer-tier, such as a business rule's "Open questions".
 */
function maintainerSectionKeys(kind: DocsUnitKind | null): Set<string> {
  if (!kind) return new Set()
  const bySection = new Map<string, DocsFieldTier[]>()
  for (const field of DOCS_TEMPLATES[kind].fields)
    bySection.set(field.section, [
      ...(bySection.get(field.section) ?? []),
      field.tier,
    ])
  return new Set(
    [...bySection]
      .filter(([, tiers]) => tiers.every((tier) => tier === 'maintainer'))
      .map(([title]) => titleKey(title))
  )
}

function readerSection(
  section: DocsSection,
  kind: DocsUnitKind | null
): DocsSection {
  const {
    possiblyStale: _possiblyStale,
    provenance: _provenance,
    generated,
    ...rest
  } = section
  void _possiblyStale
  void _provenance
  const next: DocsSection = {
    ...rest,
    sourceFingerprint: null,
    verifiedRevision: null,
  }
  if (generated) {
    const snapshot = generated.snapshot
    next.generated = {
      ...generated,
      verifiedSha: null,
      snapshot:
        section.key === 'fields' &&
        isRecord(snapshot) &&
        isRecord(snapshot.fields)
          ? {
              ...snapshot,
              fields: withoutMaintainerFields(kind, snapshot.fields),
            }
          : snapshot,
    }
  }
  if (section.key === 'fields' && section.bodyMarkdown) {
    const fields = parseFieldsMarkdown(section.bodyMarkdown)
    const kept = withoutMaintainerFields(kind, fields)
    if (Object.keys(kept).length !== Object.keys(fields).length)
      next.bodyMarkdown = `\`\`\`json\n${JSON.stringify(kept, null, 2)}\n\`\`\``
  }
  return next
}

/** A page's readiness is kept only where it decides visibility: a stub is hidden. */
function readerStatus(status: string | null | undefined) {
  return status === 'stub' ? 'stub' : null
}

function readerNavPage(page: DocsNavPage): DocsNavPage {
  const { incomplete: _incomplete, ...rest } = page
  void _incomplete
  return { ...rest, unitStatus: readerStatus(page.unitStatus) }
}

/**
 * The page detail a reader may receive (D04, D05). Maintainer-tier fields and
 * prose sections, approval, publication evidence, readiness, staleness,
 * confidence and provenance are removed. `detail`-tier fields stay, because
 * the article shows them in the collapsed "How it's built" block.
 */
export function readerPageDetail(detail: DocsPageDetail): DocsPageDetail {
  const kind = docsPageKind(detail.page)
  const hidden = maintainerSectionKeys(kind)
  const { incomplete: _incomplete, publication: _publication, ...rest } = detail
  void _incomplete
  void _publication
  return {
    ...rest,
    approval: {
      awaiting: false,
      since: null,
      approvedBy: null,
      approvedAt: null,
    },
    publication: { boundary: null, revision: null, evidence: null },
    page: { ...detail.page, unitStatus: readerStatus(detail.page.unitStatus) },
    sections: detail.sections
      .filter(
        (section) =>
          section.key === 'fields' || !hidden.has(titleKey(section.title))
      )
      .map((section) => readerSection(section, kind)),
    parents: detail.parents.map(readerNavPage),
  }
}

export function scopedPageDetail(
  detail: DocsPageDetail,
  scope: DocsReadScope
): DocsPageDetail {
  return scope === 'reader' ? readerPageDetail(detail) : detail
}
