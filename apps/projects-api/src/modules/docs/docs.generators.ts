import { GENERATOR_OWNER, type DocsRefreshInput } from '@876/projects/contracts'
import { canonicalizeJsonContract } from '@876/projects/fingerprints'
import { generateReference } from '@876/projects/doc-generators'
import { getError, type ProjectsError } from '../../http/errors.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import * as repository from './docs.generators.repository.js'

/**
 * M17 generated reference refresh. Regenerates machine facts for
 * generator-owned sections and publishes a complete composed revision under
 * the page lock. Authored prose is retained. A section refreshes only when its snapshot
 * fingerprint or generator version moved; authored sections and
 * generator/owner mismatches are refused, never coerced.
 */
export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export type RefreshResult = {
  refreshed: Array<{ sectionId: string; version: number }>
  skipped: string[]
  failed: string[]
  warnings: string[]
}

export async function refreshGeneratedSections(
  organizationId: string,
  projectRef: string,
  input: DocsRefreshInput,
  transaction?: Prisma.TransactionClient
): Promise<ServiceResult<RefreshResult>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }

  const result: RefreshResult = {
    refreshed: [],
    skipped: [],
    failed: [],
    warnings: [],
  }
  const now = BigInt(nowUnixSeconds())
  for (const item of input.sections) {
    const section = await repository.getGeneratedSection(
      tenant.id,
      project.id,
      item.sectionId,
      transaction
    )
    if (!section) {
      result.failed.push(item.sectionId)
      result.warnings.push(`Section ${item.sectionId} does not exist; skipped.`)
      result.skipped.push(item.sectionId)
      continue
    }
    const expectedOwner =
      GENERATOR_OWNER[item.generator as keyof typeof GENERATOR_OWNER]
    if (expectedOwner === undefined) {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'sections.generator',
          description: `Unknown Docs generator: ${item.generator}.`,
        }),
      }
    }
    if (section.owner !== expectedOwner) {
      result.failed.push(item.sectionId)
      result.warnings.push(
        `Section ${item.sectionId} is ${section.owner}, not ${expectedOwner}; refused.`
      )
      result.skipped.push(item.sectionId)
      continue
    }
    let generated
    try {
      generated = generateReference(item.generator, item.snapshot)
    } catch (error) {
      result.failed.push(item.sectionId)
      result.warnings.push(
        `Section ${item.sectionId}: invalid ${item.generator} snapshot (${error instanceof Error ? error.message : 'unknown error'}); skipped.`
      )
      result.skipped.push(item.sectionId)
      continue
    }
    const sameFingerprint = section.sourceFingerprint === generated.fingerprint
    const sameVersion =
      section.generatedSource?.generatorVersion === generated.generatorVersion
    if (
      sameFingerprint &&
      sameVersion &&
      section.generatedSource?.snapshotJson != null &&
      canonicalizeJsonContract(section.generatedSource.snapshotJson) ===
        canonicalizeJsonContract(item.snapshot)
    ) {
      result.skipped.push(item.sectionId)
      continue
    }
    const updated = await repository.refreshSection(
      item.sectionId,
      {
        bodyMarkdown: generated.bodyMarkdown,
        version: section.version + 1,
        sourceFingerprint: generated.fingerprint,
        verifiedRevision: input.verifiedSha,
        publicationBoundary:
          input.publicationBoundary ??
          (input.verifiedSha ? 'provider-merge' : 'workspace-observation'),
        publicationSource: input.publicationSource,
        publicationSourceId: input.publicationSourceId,
        publicationRunId: input.publicationRunId,
        verifiedAt: now,
        updatedAt: now,
        generator: generated.generator,
        generatorVersion: generated.generatorVersion,
        // The generator validates this external JSON contract; store the same
        // canonical structured source for typed renderers and Markdown exports.
        snapshotJson: JSON.parse(
          canonicalizeJsonContract(item.snapshot)
        ) as Prisma.InputJsonValue,
        rendererKey: generated.generator,
        generatedSourceId: generateId('docsGeneratedSource'),
        tenantId: tenant.id,
        projectId: project.id,
      },
      transaction
    )
    result.refreshed.push({ sectionId: updated.id, version: updated.version })
  }
  return { data: result, error: null }
}
