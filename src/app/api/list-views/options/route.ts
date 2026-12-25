import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'

import {
  authorizeListView,
  badViewRequest,
  viewFailure,
} from '@/lib/views/view-api'
import { loadViewOptions } from '@/lib/views/load-view-options'

const id = z.string().trim().min(1).max(160)
const querySchema = z.object({
  record: z.enum([
    'person',
    'customer',
    'project',
    'initiative',
    'goal',
    'cycle',
    'release',
    'task-list',
    'issue',
    'team',
  ]),
  q: z.string().trim().max(200).optional(),
  cursor: id.optional(),
  projectId: id.optional(),
  ids: z
    .string()
    .transform((value) => value.split(',').filter(Boolean))
    .pipe(z.array(id).min(1).max(100))
    .optional(),
})

/** Searches the records a relation filter can name, or names given ones. */
export async function GET(request: Request) {
  const search = new URL(request.url).searchParams
  const access = await authorizeListView(
    search.get('resource'),
    search.get('project')
  )
  if (access.response) return access.response
  const query = querySchema.safeParse(Object.fromEntries(search))
  if (!query.success) return badViewRequest('Invalid search.')
  const result = await loadViewOptions(access.orgId, access.actor, query.data)
  return result.error
    ? viewFailure(result.error)
    : apiJson({ data: result.data })
}
