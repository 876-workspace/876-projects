import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { PROJECT_STATUSES } from '@876/projects/contracts'
import {
  manualProjectIdentitySchema,
  projectLogoUploadSchema,
} from '@876/projects/project-identity'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const seconds = z.number().int().nullable()
const bodySchema = z
  .strictObject({
    identity: manualProjectIdentitySchema.nullable().optional(),
    logo: projectLogoUploadSchema.nullable().optional(),
    refreshIdentity: z.literal(true).optional(),
    expectedRevision: z.number().int().nonnegative().optional(),
    name: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(20000).nullable().optional(),
    leadUserId: z.string().min(1).nullable().optional(),
    visibility: z.enum(['organization', 'private']).optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
    priority: z.enum(['none', 'low', 'medium', 'high', 'urgent']).optional(),
    dependencyConflictMode: z.enum(['off', 'advisory', 'strict']).optional(),
    defaultDependencySatisfiedWhen: z
      .enum(['completed', 'merged', 'deployed', 'accepted'])
      .optional(),
    startDate: seconds.optional(),
    targetDate: seconds.optional(),
    startDatePrecision: z
      .enum(['year', 'half', 'quarter', 'month', 'day'])
      .optional(),
    targetDatePrecision: z
      .enum(['year', 'half', 'quarter', 'month', 'day'])
      .optional(),
  })
  .refine(
    (body) =>
      Object.keys(body).filter((key) => key !== 'expectedRevision').length > 0
  )

export async function PATCH(
  request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const { projectId } = await context.params
  const body = bodySchema.safeParse(await request.json().catch(() => null))
  if (!body.success)
    return apiJson(
      {
        error:
          body.error.issues[0]?.path[0] === 'logo'
            ? body.error.issues[0].message
            : 'Enter a valid project update.',
      },
      { status: 422 }
    )
  const result = await projects.projects.update(
    auth.orgId,
    projectId,
    body.data
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
