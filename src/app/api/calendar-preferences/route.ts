import 'server-only'

import { NextResponse } from 'next/server'
import {
  CALENDAR_PREFERENCES_KEY,
  calendarPreferencesSchema,
} from '@876/projects/preferences'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export async function POST(request: Request) {
  const auth = await requireApiAccess({
    module: 'calendar',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const location = new URL('/settings/calendar', request.url)
  const form = await request.formData().catch(() => null)
  const weekStart = form?.get('weekStart')
  const revision = form?.get('revision')
  const value = calendarPreferencesSchema.safeParse({
    weekStart:
      typeof weekStart === 'string' && /^\d$/.test(weekStart)
        ? Number(weekStart)
        : NaN,
    locale: form?.get('locale'),
    dateStyle: form?.get('dateStyle'),
    hourCycle: form?.get('hourCycle'),
    timeZone: form?.get('timeZone'),
  })
  if (
    !value.success ||
    typeof revision !== 'string' ||
    !/^\d+$/.test(revision) ||
    !Number.isSafeInteger(Number(revision))
  ) {
    location.searchParams.set(
      'error',
      value.success
        ? 'Reload the page before saving.'
        : (value.error.issues[0]?.message ?? 'Check your selections.')
    )
  } else {
    const result = await projects.preferences.set(
      auth.orgId,
      CALENDAR_PREFERENCES_KEY,
      {
        scopeId: auth.userId,
        scopeType: 'user',
        expectedRevision: Number(revision),
        value: value.data,
      },
      { actorUserId: auth.userId }
    )
    if (result.error) location.searchParams.set('error', result.error.message)
    else location.searchParams.set('saved', 'yes')
  }
  return NextResponse.redirect(location, 303)
}
