import 'server-only'

import { z } from 'zod'

import { projects } from '@/lib/clients/projects'
import { initiativeRoute } from '../_lib'

export const runtime = 'nodejs'

const schema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  filters: z.record(z.string(), z.unknown()),
  display: z.record(z.string(), z.unknown()).optional(),
  visibility: z.enum(['personal', 'shared']).optional(),
})

/** Saves the current Initiative list state as a tenant-scoped view. */
export const POST = initiativeRoute(
  'projects.edit',
  schema,
  ({ orgId }, body) =>
    projects.savedViews.create(orgId, {
      subjectType: 'initiative',
      scopeType: 'tenant',
      ...body,
    } as Parameters<typeof projects.savedViews.create>[1])
)
