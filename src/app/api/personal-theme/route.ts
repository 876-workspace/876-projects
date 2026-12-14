import 'server-only'

import { z } from 'zod'
import { NextResponse } from 'next/server'
import { apiJson } from '@876/projects/shared/core/api'
import {
  PERSONAL_THEME_KEY,
  personalThemeSchema,
} from '@876/projects/preferences'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

const appearanceInput = z.strictObject({
  workspaceId: z.string().trim().min(1).max(200),
  revision: z.number().int().nonnegative(),
  value: personalThemeSchema,
})

function store(
  auth: { orgId: string; userId: string },
  input: z.infer<typeof appearanceInput>
) {
  return projects.preferences.set(
    auth.orgId,
    PERSONAL_THEME_KEY,
    {
      scopeType: 'user',
      scopeId: auth.userId,
      value: input.value,
      expectedRevision: input.revision,
    },
    { actorUserId: auth.userId }
  )
}

export async function PATCH(request: Request) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const input = appearanceInput.safeParse(
    await request.json().catch(() => null)
  )
  if (!input.success)
    return apiJson(
      {
        data: null,
        error: {
          code: 'projects/invalid-request',
          message: 'Choose a valid personal theme.',
        },
      },
      { status: 400 }
    )
  if (input.data.workspaceId !== auth.orgId)
    return apiJson(
      {
        data: null,
        error: {
          code: 'projects/theme-workspace-changed',
          message: 'Switch back to that workspace to change its theme.',
        },
      },
      { status: 409 }
    )
  const result = await store(auth, input.data)
  if (result.error || !result.data) {
    const code = result.error?.code ?? 'projects/theme-save-failed'
    return apiJson(
      {
        data: null,
        error: {
          code,
          message:
            result.error?.message ?? 'The personal theme could not be saved.',
        },
      },
      {
        status:
          code === 'projects/preference-revision-conflict'
            ? 409
            : projectsErrorStatus(code),
      }
    )
  }
  return apiJson({
    data: { value: input.data.value, revision: result.data.revision },
    error: null,
  })
}

export async function POST(request: Request) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const url = new URL('/settings/theme', request.url)
  const form = await request.formData().catch(() => null)
  const revision = form?.get('revision')
  const mode = form?.get('mode')
  const parts =
    mode === 'custom'
      ? { mode, base: form?.get('base'), accent: form?.get('accent') }
      : { mode }
  const input = appearanceInput.safeParse({
    workspaceId: form?.get('workspaceId'),
    revision:
      typeof revision === 'string' && /^\d+$/.test(revision)
        ? Number(revision)
        : NaN,
    value: parts,
  })
  if (!input.success)
    url.searchParams.set(
      'error',
      'Choose a valid color theme and a six-digit hex color for a custom accent.'
    )
  else if (input.data.workspaceId !== auth.orgId)
    url.searchParams.set(
      'error',
      'Switch back to that workspace to change its theme.'
    )
  else {
    const result = await store(auth, input.data)
    if (result.error || !result.data)
      url.searchParams.set(
        'error',
        result.error?.message ?? 'The personal theme could not be saved.'
      )
    else url.searchParams.set('saved', 'yes')
  }
  return NextResponse.redirect(url, 303)
}
