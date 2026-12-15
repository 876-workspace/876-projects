import 'server-only'

import { NextResponse } from 'next/server'
import {
  INTERACTION_PREFERENCES_KEY,
  interactionPreferencesSchema,
} from '@876/projects/preferences'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export async function POST(request: Request) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const location = new URL('/settings/interaction', request.url)
  const form = await request.formData().catch(() => null)
  const shortcuts = form?.get('shortcuts')
  const usageRing = form?.get('usageRing')
  const revision = form?.get('revision')
  const result = interactionPreferencesSchema.safeParse({
    shortcuts:
      shortcuts === 'on' ? true : shortcuts === 'off' ? false : undefined,
    usageRing:
      usageRing === 'on' ? true : usageRing === 'off' ? false : undefined,
    commentSend: form?.get('commentSend'),
    commentLinks: form?.get('commentLinks'),
    commentCaret: form?.get('commentCaret'),
  })
  if (
    !result.success ||
    typeof revision !== 'string' ||
    !/^\d+$/.test(revision) ||
    !Number.isSafeInteger(Number(revision))
  ) {
    location.searchParams.set(
      'error',
      'Check your choices and reload before saving.'
    )
  } else {
    const saved = await projects.preferences.set(
      auth.orgId,
      INTERACTION_PREFERENCES_KEY,
      {
        scopeId: auth.userId,
        scopeType: 'user',
        expectedRevision: Number(revision),
        value: result.data,
      },
      { actorUserId: auth.userId }
    )
    if (saved.error) location.searchParams.set('error', saved.error.message)
    else location.searchParams.set('saved', 'yes')
  }
  return NextResponse.redirect(location, 303)
}
