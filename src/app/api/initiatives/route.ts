import 'server-only'

import { z } from 'zod'

import { projects } from '@/lib/clients/projects'
import { initiativeFieldsSchema } from '@/features/initiatives/initiative-input'
import { initiativeRoute } from './_lib'

export const runtime = 'nodejs'

const createSchema = initiativeFieldsSchema.extend({
  name: z.string().trim().min(1).max(200),
  parentInitiativeId: z.string().min(1).nullable().optional(),
})

export const POST = initiativeRoute(
  'projects.edit',
  createSchema,
  ({ orgId }, body) => projects.initiatives.create(orgId, body)
)
