import {
  projectSourceSchema,
  projectSourceObservationSchema,
  normalizeRepositoryPath,
  type ProjectSourceObservation,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { detectSoftware } from '@876/projects/software-detection'
import { projectSourceDetectionListSchema } from '@876/projects/contracts'
import { getLogger } from '../../platform/logger.js'
import * as tenants from '../tenants/index.js'
import * as projects from '../projects/index.js'
import * as repository from './software.sources.repository.js'
import type { Prisma } from '../../db/generated/prisma/client.js'

export function findProjectSource(
  tenantId: string,
  projectId: string,
  id: string,
  transaction?: Prisma.TransactionClient
) {
  return repository.findSource(tenantId, projectId, id, transaction)
}

export async function projectCapabilities(tenantId: string, projectId: string) {
  const sources = await repository.listSources(tenantId, projectId)
  return [
    ...new Set(
      sources.flatMap((source) => {
        const parsed = projectSourceObservationSchema.safeParse(
          source.observation
        )
        if (!parsed.success) return []
        return detectSoftware({
          manifests: parsed.data.manifests,
          encounteredPaths: [],
        })
          .capabilities.filter((item) => item.confidence !== 'low')
          .map((item) => item.capability)
      })
    ),
  ]
}

export async function listProjectSources(
  organizationId: string,
  projectRef: string
) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const sources = await repository.listSources(tenant.id, project.id)
  return {
    data: projectSourceDetectionListSchema.parse(
      sources.flatMap((row) => {
        const parsed = projectSourceObservationSchema.safeParse(row.observation)
        if (!parsed.success) return []
        const observation = parsed.data
        return [
          {
            source: {
              ...observation,
              object: 'projects.project-source' as const,
              id: row.id,
              projectId: row.projectId,
              providerConnectionId: row.providerConnectionId,
            },
            detection: detectSoftware({
              manifests: observation.manifests,
              encounteredPaths: [],
            }),
          },
        ]
      })
    ),
    error: null,
  }
}

export async function observeProjectSource(
  organizationId: string,
  projectRef: string,
  input: ProjectSourceObservation
) {
  const parsed = projectSourceObservationSchema.safeParse(input)
  if (!parsed.success)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Invalid bounded Project Source observation.',
      }),
    }
  input = parsed.data
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  if (input.observedAt > nowUnixSeconds() + 300)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'observedAt',
        description: 'Observation timestamp is in the future.',
      }),
    }
  try {
    if (input.rootPath) normalizeRepositoryPath(input.rootPath)
    for (const manifest of input.manifests)
      normalizeRepositoryPath(manifest.path)
  } catch {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'rootPath',
        description: 'Source paths must remain relative to the source root.',
      }),
    }
  }
  const row = await repository.observeSource(tenant.id, project.id, input)
  const detection = detectSoftware({
    manifests: input.manifests,
    encounteredPaths: [],
  })
  getLogger('software-observation').info(
    {
      projectId: project.id,
      sourceId: row.id,
      capabilities: detection.capabilities.length,
      rejectedSuggestions: detection.rejectedSuggestions ?? 0,
      lowConfidenceSuggestions: detection.entitySuggestions.filter(
        (item) => item.confidence === 'low'
      ).length,
    },
    'software.observed'
  )
  return {
    data: projectSourceSchema.parse({
      ...projectSourceObservationSchema.parse(row.observation),
      object: 'projects.project-source',
      id: row.id,
      projectId: row.projectId,
      providerConnectionId: row.providerConnectionId,
    }),
    error: null,
  }
}
