import 'server-only'

import { handleSubscription } from '@/app/api/_lib/subscription-route'
import { requireApiAccess } from '@/lib/auth/api-permission'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

type Context = { params: Promise<{ projectId: string }> }

async function handle(method: 'GET' | 'PUT' | 'DELETE', { params }: Context) {
  const auth: ApiContext = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response

  const { projectId } = await params
  return handleSubscription(method, auth, {
    subjectType: 'project',
    subjectId: decodeURIComponent(projectId),
  })
}

export const GET = (_request: Request, context: Context) =>
  handle('GET', context)
export const PUT = (_request: Request, context: Context) =>
  handle('PUT', context)
export const DELETE = (_request: Request, context: Context) =>
  handle('DELETE', context)
