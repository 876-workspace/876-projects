import 'server-only'

import { z } from 'zod'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { resolveCallerRoleKeys } from '@/lib/custom-modules/api-access'
import { serviceWithRoleKeys } from '@/lib/custom-modules/service-with-roles'

type Props = { params: Promise<{ moduleId: string; recordId: string }> }
const buttonInput = z.strictObject({
  ruleId: z.string().trim().min(1).max(120),
  requestId: z.uuid(),
})

export async function GET(request: Request, { params }: Props) {
  const auth = await requireApiAccess({
    module: ['custom-data', 'automation'],
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const { moduleId, recordId } = await params
  const roles = await resolveCallerRoleKeys(auth.userId, auth.orgId)
  const response = await serviceWithRoleKeys(
    roles
  ).customModules.listRecordButtons(auth.orgId, moduleId, recordId, {
    signal: request.signal,
  })
  if (response.error) return projectsFailure(response.error)
  return apiJson(
    { data: response.data, error: null },
    { headers: { 'Cache-Control': 'private, no-store' } }
  )
}

export async function POST(request: Request, { params }: Props) {
  const auth = await requireApiAccess({
    module: ['custom-data', 'automation'],
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const parsed = buttonInput.safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return apiJson(
      {
        data: null,
        error: {
          code: 'projects/invalid-request',
          message: 'Choose an automation to run.',
        },
      },
      { status: 400 }
    )
  const { moduleId, recordId } = await params
  const roles = await resolveCallerRoleKeys(auth.userId, auth.orgId)
  const response = await serviceWithRoleKeys(
    roles
  ).customModules.runRecordButton(auth.orgId, moduleId, recordId, parsed.data, {
    signal: request.signal,
  })
  if (response.error) return projectsFailure(response.error)
  return apiJson({ data: response.data, error: null }, { status: 202 })
}
