import { z } from 'zod'
import {
  docsAreaPrepareInputSchema,
  docsAreaBatchInputSchema,
  docsAreaBatchResultSchema,
  docsSourceEvidenceSchema,
} from '@876/projects/contracts'
import { fingerprintJsonContract } from '@876/projects/fingerprints'
import { getError } from '../../http/errors.js'
import * as tenants from '../tenants/index.js'
import * as projects from '../projects/index.js'
import { readDocsArea } from './docs.area.js'
import * as repository from './docs.area-publication.repository.js'

export async function prepareArea(
  organizationId: string,
  projectRef: string,
  input: z.infer<typeof docsAreaPrepareInputSchema>
) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const context = await readDocsArea(organizationId, projectRef, input)
  if (context.error) return context
  const source = docsSourceEvidenceSchema.parse(input.source)
  try {
    const session = await repository.prepareSession(tenant.id, project.id, {
      ...input,
      source,
    })
    return { data: { context: context.data, session }, error: null }
  } catch (error) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description:
          error instanceof Error ? error.message : 'Area preparation failed.',
      }),
    }
  }
}

export async function publishArea(
  organizationId: string,
  projectRef: string,
  input: z.infer<typeof docsAreaBatchInputSchema>
) {
  if (Buffer.byteLength(JSON.stringify(input)) > 1024 * 1024)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Area publication exceeds the bounded batch budget.',
      }),
    }
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const { observedAt: _observedAt, ...sourceState } = input.source
  void _observedAt
  const fingerprint = fingerprintJsonContract('docs-area-batch', {
    areaSessionId: input.areaSessionId,
    sourceState,
    patches: input.patches,
  }).fingerprint
  try {
    return {
      data: docsAreaBatchResultSchema.parse(
        await repository.publishBatch(
          organizationId,
          tenant.id,
          project.id,
          input,
          fingerprint
        )
      ),
      error: null,
    }
  } catch (error) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description:
          error instanceof Error ? error.message : 'Area batch rolled back.',
      }),
    }
  }
}
