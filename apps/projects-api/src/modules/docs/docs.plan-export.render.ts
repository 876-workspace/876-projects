import {
  planExportSchema,
  type PlanExport,
  type PlanExportFormat,
} from '@876/projects/contracts'
import {
  extractExportHeadings,
  importMarkdown,
  migrateRichDoc,
  renderExportDocument,
  RichDocError,
  richDocToStaticHtml,
  validateRichDoc,
  type RichDoc,
  type RichDocLoss,
} from '@876/projects/richdoc'
import { getError } from '../../http/errors.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import type { ServiceResult } from './docs.plans.service.js'
import {
  PLAN_EXPORT_HTML_CONVERTER_VERSIONS,
  PLAN_EXPORT_CONVERTER_VERSIONS,
} from './docs.plans.content.js'
import {
  collectExportImageUrls,
  embedExportImages,
  rewriteEmbeddedSources,
} from './docs.plan-export.assets.js'

/**
 * Shared plan-export renderer. The Wiki service and the Docs M3
 * compatibility service fetch identical revision payloads from their own
 * stores, then render through this module so exports stay byte-identical.
 */

export interface PlanExportRequest {
  format?: PlanExportFormat
  revisionId?: string
  /** Approved https hosts for self-contained embeds. Defaults to env. */
  assetHosts?: readonly string[]
  fetchImpl?: Parameters<typeof embedExportImages>[1]['fetchImpl']
}

export interface PlanExportSource {
  title: string
  body: string
  sourceFormat: 'markdown' | 'richdoc'
  storedContent: unknown
  webUrl: string
  revisionId: string
}

function exportAssetHosts(override?: readonly string[]): string[] {
  if (override) return [...override]
  const raw = process.env.PLAN_EXPORT_ASSET_HOSTS ?? ''
  return raw
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter((host) => host.length > 0)
}

function storedRichDoc(
  content: unknown
):
  | { doc: RichDoc; error: null }
  | { doc: null; error: ReturnType<typeof getError> } {
  const validated = validateRichDoc(content)
  if (!validated.success) {
    return {
      doc: null,
      error: getError('projects/internal-error', {
        description: `Stored rich content failed validation: ${validated.issues[0]?.message ?? validated.issues[0]?.code ?? 'unknown'}.`,
      }),
    }
  }
  try {
    return { doc: migrateRichDoc(validated.doc), error: null }
  } catch (error) {
    const issue = error instanceof RichDocError ? error.issues[0] : undefined
    return {
      doc: null,
      error: getError('projects/internal-error', {
        description: `Stored rich content is unsupported: ${issue?.message ?? issue?.code ?? 'unknown'}.`,
      }),
    }
  }
}

/**
 * Export one plan revision as Markdown, semantic static HTML, or
 * self-contained HTML. HTML builds on the A2 static renderer; Markdown
 * sources pass through the importer with disclosed losses. Self-contained
 * output embeds only approved-host images within budget and reports
 * honestly when remote references remain.
 */
export async function renderPlanExport(
  source: PlanExportSource,
  options: PlanExportRequest = {}
): Promise<ServiceResult<PlanExport>> {
  const format = options.format ?? 'markdown'
  const { title, body, sourceFormat, storedContent, webUrl, revisionId } =
    source

  const exportedAt = nowUnixSeconds()
  if (format === 'markdown') {
    return {
      data: planExportSchema.parse({
        object: 'projects.plan-export',
        format,
        contentType: 'text/markdown; charset=utf-8',
        sourceFormat,
        converterVersion: PLAN_EXPORT_CONVERTER_VERSIONS[sourceFormat],
        title,
        body,
        webUrl,
        revisionId,
        exportedAt,
      }),
      error: null,
    }
  }

  let doc: RichDoc
  let losses: RichDocLoss[] = []
  if (sourceFormat === 'richdoc') {
    const resolved = storedRichDoc(storedContent)
    if (resolved.error) return { data: null, error: resolved.error }
    doc = resolved.doc
  } else {
    const imported = importMarkdown(body)
    doc = imported.doc
    losses = [...imported.losses]
  }

  let bodyHtml = richDocToStaticHtml(doc)
  const imageUrls = collectExportImageUrls(doc)
  let externalRefs: { url: string; reason: string }[] = []
  let assetsEmbedded: { count: number; bytes: number } | undefined
  if (format === 'self-contained-html' && imageUrls.length > 0) {
    const embedded = await embedExportImages(imageUrls, {
      allowedHosts: exportAssetHosts(options.assetHosts),
      fetchImpl: options.fetchImpl ?? fetch,
    })
    bodyHtml = rewriteEmbeddedSources(bodyHtml, embedded.embedded)
    externalRefs = embedded.externalRefs
    assetsEmbedded = embedded.assetsEmbedded
  } else if (imageUrls.length > 0) {
    externalRefs = imageUrls.map((url) => ({
      url,
      reason: 'linked remotely in static-html exports',
    }))
  }

  const selfContained = externalRefs.length === 0
  const shellDisclosures = externalRefs.map(
    (ref) => `Image kept remote: ${ref.url} (${ref.reason})`
  )
  const html = renderExportDocument({
    title,
    bodyHtml,
    headings: extractExportHeadings(doc),
    revisionId,
    sourceFormat,
    converterVersion: PLAN_EXPORT_HTML_CONVERTER_VERSIONS[sourceFormat],
    exportedAt: new Date(exportedAt * 1000).toISOString(),
    webUrl,
    disclosures: shellDisclosures,
  })

  return {
    data: planExportSchema.parse({
      object: 'projects.plan-export',
      format,
      contentType: 'text/html; charset=utf-8',
      sourceFormat,
      converterVersion: PLAN_EXPORT_HTML_CONVERTER_VERSIONS[sourceFormat],
      title,
      body: html,
      webUrl,
      revisionId,
      exportedAt,
      selfContained,
      ...(externalRefs.length > 0 ? { externalRefs } : {}),
      ...(assetsEmbedded && assetsEmbedded.count > 0 ? { assetsEmbedded } : {}),
      ...(losses.length > 0 ? { losses } : {}),
    }),
    error: null,
  }
}
