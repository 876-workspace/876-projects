import { z } from 'zod'
import { getError, type ProjectsError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import * as tenants from '../tenants/index.js'
import * as repository from './code.repository.js'
import { serializeUserLink } from './code.serializers.js'

export const githubUserLinkInputSchema = z.strictObject({
  userId: z.string().min(1).max(100),
  githubUserId: z.string().regex(/^[1-9][0-9]{0,18}$/),
  githubLogin: z
    .string()
    .regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})(?:\[bot\])?$/),
  actorUserId: z.string().min(1).max(100).optional(),
})
export const githubUserLinkUpdateSchema = githubUserLinkInputSchema
  .omit({ actorUserId: true })
  .partial()

const isUniqueViolation = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  (error as { code?: string }).code === 'P2002'

async function tenantOf(organizationId: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  return tenant ?? getError('projects/tenant-not-found')
}
const fail = (error: ProjectsError) => ({ data: null, error }) as const

/** Resolves a GitHub account to its linked Projects user, or null. */
export async function resolveUserByGitHubId(
  tenantId: string,
  githubUserId: string
): Promise<string | null> {
  const link = await repository.findUserLinkByGitHubId(tenantId, githubUserId)
  return link?.userId ?? null
}

export async function listUserLinks(organizationId: string) {
  const tenant = await tenantOf(organizationId)
  if ('code' in tenant) return fail(tenant)
  const rows = await repository.listUserLinks(tenant.id)
  return { data: rows.map(serializeUserLink), error: null }
}

export async function createUserLink(
  organizationId: string,
  input: z.infer<typeof githubUserLinkInputSchema>,
  actor: string
): Promise<ServiceResult<ReturnType<typeof serializeUserLink>>> {
  const tenant = await tenantOf(organizationId)
  if ('code' in tenant) return fail(tenant)
  try {
    const row = await repository.createUserLink({
      tenantId: tenant.id,
      userId: input.userId,
      githubUserId: input.githubUserId,
      githubLogin: input.githubLogin,
      createdBy: actor,
    })
    return { data: serializeUserLink(row), error: null }
  } catch (error) {
    if (isUniqueViolation(error))
      return fail(getError('projects/github-user-link-conflict'))
    throw error
  }
}

export async function updateUserLink(
  organizationId: string,
  id: string,
  input: z.infer<typeof githubUserLinkUpdateSchema>
): Promise<ServiceResult<ReturnType<typeof serializeUserLink>>> {
  const tenant = await tenantOf(organizationId)
  if ('code' in tenant) return fail(tenant)
  if (!(await repository.getUserLink(tenant.id, id)))
    return fail(getError('projects/github-user-link-not-found'))
  try {
    const row = await repository.updateUserLink(tenant.id, id, input)
    return { data: serializeUserLink(row), error: null }
  } catch (error) {
    if (isUniqueViolation(error))
      return fail(getError('projects/github-user-link-conflict'))
    throw error
  }
}

export async function deleteUserLink(organizationId: string, id: string) {
  const tenant = await tenantOf(organizationId)
  if ('code' in tenant) return fail(tenant)
  const removed = await repository.deleteUserLink(tenant.id, id)
  if (removed.count === 0)
    return fail(getError('projects/github-user-link-not-found'))
  return { data: { id, deleted: true as const }, error: null }
}
