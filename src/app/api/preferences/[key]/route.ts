import { NextResponse, type NextRequest } from 'next/server'
import type { PreferenceScopeType } from '@876/projects'
import { apiJson } from '@876/projects/shared/core/api'
import {
  requireApiAccess,
  requireApiPermission,
} from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ key: string }> }
) {
  const { key } = await context.params
  const formData = await request.formData()

  const scopeType = formData.get('scopeType') as PreferenceScopeType | null
  const scopeId = formData.get('scopeId') as string | null
  const action = (formData.get('action') as string | null) ?? 'set'
  const rawExpectedRevision = formData.get('expectedRevision') as string | null
  const projectId = (formData.get('projectId') as string | null) || undefined
  const returnTo =
    (formData.get('returnTo') as string | null) || '/settings/agents'

  if (!scopeType || !scopeId) {
    return apiJson({ error: 'Missing scope parameters.' }, { status: 400 })
  }

  let orgId: string
  let actorUserId: string
  let actorPermissions: string[] | undefined

  if (scopeType === 'user') {
    const auth = await requireApiAccess({
      module: 'projects',
      permission: 'projects.view',
    })
    if (auth.response) return auth.response
    if (scopeId !== auth.userId) {
      return apiJson({ error: 'Forbidden.' }, { status: 403 })
    }
    orgId = auth.orgId
    actorUserId = auth.userId
    actorPermissions = undefined
  } else {
    const auth = await requireApiPermission('settings.edit')
    if (auth.response) return auth.response
    orgId = auth.orgId
    actorUserId = auth.userId
    actorPermissions = ['settings.edit']
  }

  const actorOptions = {
    actorUserId,
    actorPermissions,
  }

  const expRev = rawExpectedRevision ? Number(rawExpectedRevision) : undefined

  let result: { data: unknown; error: { message: string } | null }

  if (action === 'clear') {
    result = await projects.preferences.clear(
      orgId,
      key,
      {
        scopeType,
        scopeId,
        expectedRevision: expRev && expRev > 0 ? expRev : undefined,
      },
      actorOptions
    )
  } else {
    const rawValue = formData.get('value')
    let parsedValue: unknown = rawValue
    if (typeof rawValue === 'string') {
      try {
        parsedValue = JSON.parse(rawValue)
      } catch {
        parsedValue = rawValue
      }
    }

    result = await projects.preferences.set(
      orgId,
      key,
      {
        scopeType,
        scopeId,
        value: parsedValue,
        expectedRevision: Number.isFinite(expRev) ? expRev : undefined,
        projectId,
      },
      actorOptions
    )
  }

  const targetUrl = new URL(returnTo, request.url)
  if (result.error) {
    targetUrl.searchParams.set('error', result.error.message)
    return NextResponse.redirect(targetUrl, 303)
  }
  targetUrl.searchParams.delete('error')
  return NextResponse.redirect(targetUrl, 303)
}
