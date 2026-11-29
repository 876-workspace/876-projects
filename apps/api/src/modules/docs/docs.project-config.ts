import {
  archetypeForProfile,
  defaultDocsProjectConfig,
  docsProjectConfigInputSchema,
  docsProjectConfigSchema,
  softwareProfileSchema,
  type DocsProjectConfig,
} from '@876/projects/contracts'
import { getError, type ProjectsError } from '../../http/errors.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import * as projects from '../projects/index.js'
import * as software from '../software/index.js'
import * as tenants from '../tenants/index.js'
import * as repository from './docs.project-config.repository.js'
import { archetypesForCapabilities } from '@876/projects/software-detection'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export function ensureDefaultProjectConfig(
  ...args: Parameters<typeof repository.ensureDefaultProjectConfig>
) {
  return repository.ensureDefaultProjectConfig(...args)
}

async function resolveScope(organizationId: string, projectRef: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  return { data: { tenant, project }, error: null }
}

export async function getProjectConfig(
  organizationId: string,
  projectRef: string
): Promise<ServiceResult<DocsProjectConfig>> {
  const scope = await resolveScope(organizationId, projectRef)
  if (!scope.data) return scope
  const row = await repository.getProjectConfig(
    scope.data.tenant.id,
    scope.data.project.id
  )
  const hasExplicitConfig = row !== null && row.archetypes.length > 0
  const capabilities = hasExplicitConfig
    ? []
    : await software.projectCapabilities(
        scope.data.tenant.id,
        scope.data.project.id
      )
  const inferredArchetypes = hasExplicitConfig
    ? null
    : [
        ...new Set([
          ...archetypesForCapabilities(capabilities),
          ...(
            await software.listEntities(
              scope.data.tenant.id,
              scope.data.project.id,
              500
            )
          ).map((entity) =>
            archetypeForProfile(softwareProfileSchema.parse(entity.profile))
          ),
        ]),
      ]
  const config = hasExplicitConfig
    ? docsProjectConfigSchema.parse({
        object: 'projects.docs-project-config' as const,
        archetypes: row.archetypes,
        categoryGroups: row.categoryGroups,
        updatedAt: Number(row.updatedAt),
      })
    : defaultDocsProjectConfig(
        inferredArchetypes ?? [],
        row ? Number(row.updatedAt) : undefined
      )
  return { data: config, error: null }
}

export async function updateProjectConfig(
  organizationId: string,
  projectRef: string,
  input: unknown
): Promise<ServiceResult<DocsProjectConfig>> {
  const scope = await resolveScope(organizationId, projectRef)
  if (!scope.data) return scope
  const parsed = docsProjectConfigInputSchema.safeParse(input)
  if (!parsed.success)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'archetypes',
        description: 'Select one or more supported Docs archetypes.',
      }),
    }
  const config = defaultDocsProjectConfig(
    parsed.data.archetypes,
    nowUnixSeconds()
  )
  const row = await repository.saveProjectConfig({
    tenantId: scope.data.tenant.id,
    projectId: scope.data.project.id,
    archetypes: config.archetypes,
    categoryGroups: config.categoryGroups,
    updatedAt: BigInt(config.updatedAt),
  })
  return {
    data: docsProjectConfigSchema.parse({
      object: 'projects.docs-project-config',
      archetypes: row.archetypes,
      categoryGroups: row.categoryGroups,
      updatedAt: Number(row.updatedAt),
    }),
    error: null,
  }
}
