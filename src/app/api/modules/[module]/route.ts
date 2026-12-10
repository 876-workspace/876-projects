import type { NextRequest } from 'next/server'
import { requireApiPermission } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { apiJson } from '@876/projects/shared/core/api'

export async function POST(request: NextRequest, context: { params: Promise<{ module: string }> }) {
  const access = await requireApiPermission('settings.edit')
  if (access.response) return access.response
  const { module } = await context.params
  const value = (await request.formData()).get('isEnabled')
  if (value !== 'true' && value !== 'false') return apiJson({ error: 'Invalid module state.' }, { status: 400 })
  const result = await projects.modules.update(access.orgId, module, { isEnabled: value === 'true' }, { actorUserId: access.userId })
  if (result.error) return apiJson({ error: result.error }, { status: 400 })
  // Keep the form redirect on the browser-visible origin behind reverse proxies.
  return new Response(null, { status: 303, headers: { Location: '/settings/modules' } })
}
