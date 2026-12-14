import 'server-only'

import { z } from 'zod'

import { projects } from '@/lib/clients/projects'
import { initiativeFieldsSchema } from '@/features/initiatives/initiative-input'
import { initiativeRoute, segment } from '../_lib'

export const runtime = 'nodejs'

type Context = { params: Promise<{ initiativeId: string }> }

const updateSchema = initiativeFieldsSchema.extend({
  name: z.string().trim().min(1).max(200).optional(),
  archived: z.boolean().optional(),
  expectedRevision: z.number().int().nonnegative(),
})

export async function PATCH(request: Request, { params }: Context) {
  const { initiativeId } = await params
  return initiativeRoute('projects.edit', updateSchema, ({ orgId }, body) =>
    projects.initiatives.update(orgId, segment(initiativeId), body)
  )(request)
}

export async function DELETE(request: Request, { params }: Context) {
  const { initiativeId } = await params
  return initiativeRoute('projects.edit', null, ({ orgId }) =>
    projects.initiatives.delete(orgId, segment(initiativeId))
  )(request)
}
