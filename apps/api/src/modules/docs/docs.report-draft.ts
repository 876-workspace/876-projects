import { researchSourcesSchema } from '@876/projects/contracts'
import { applyPatch } from './docs.apply.js'
import * as repository from './docs.apply.repository.js'
import * as revisions from './docs.revisions.repository.js'

export type ReportDraftInput = {
  tenantId: string
  projectId: string
  runId: string
  executionId: string
  reportId: string
  title: string
  summary: string
  bodyMarkdown: string
  artifactMetadata: unknown
}

/** Research drafts use the same revision and publication path as authored Docs. */
export async function writeReportDraft(organizationId: string, input: ReportDraftInput) {
  return repository.withReportDraft(input.tenantId, input.projectId, async (transaction) => {
    const key = `report-${input.reportId.replaceAll('_', '-')}`
    const page = await repository.findPageByKey(input.tenantId, input.projectId, key, transaction)
    const current = page ? await revisions.getPageSections(input.tenantId, page.id, transaction) : []
    const parsed = researchSourcesSchema.safeParse(input.artifactMetadata)
    const sources = parsed.success ? parsed.data.sources : []
    const reportPath = `/reports/runs/${encodeURIComponent(input.reportId)}`
    const sections = [
      { key: 'findings', title: 'Findings', bodyMarkdown: `${input.bodyMarkdown}\n\n[Execution report](${reportPath})` },
      { key: 'sources', title: 'Sources', bodyMarkdown: sources.length ? sources.map((source) => `- [${source.title}](${source.url}): ${source.claim} (${source.verified ? 'verified' : 'unverified'})`).join('\n') : 'Unsourced: no sources supplied.' },
    ]
    return applyPatch(organizationId, input.projectId, {
      operation: 'patch',
      ...(page ? { pageRef: page.id, expectedStructureVersion: page.structureVersion } : { createPage: {
        key, title: input.title, summary: (input.summary || input.title).slice(0, 160),
        mode: 'explanation' as const, audience: 'internal' as const, visibility: 'internal' as const,
      } }),
      runId: input.runId, executionId: input.executionId,
      draftedBy: { kind: 'execution', id: input.executionId },
      sections: sections.map((section, order) => ({
        ...section, order, owner: 'authored', contentFormat: 'markdown',
        ...(current.find((item) => item.key === section.key) ? { expectedVersion: current.find((item) => item.key === section.key)!.version } : {}),
      })),
    }, { tenant: { id: input.tenantId }, project: { id: input.projectId }, transaction })
  })
}
