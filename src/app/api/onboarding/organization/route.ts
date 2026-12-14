import 'server-only'

import { preferenceProfileKeySchema } from '@876/projects/preferences'
import { apiJson } from '@876/projects/shared/core/api'
import * as Sentry from '@sentry/nextjs'
import { cookies } from 'next/headers'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { getPlatformClient } from '@/lib/clients/platform'
import { getAuthSession, isSignedSession } from '@/lib/auth/session'
import { PROJECTS_APP_SLUG } from '@/lib/projects-app'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

const organizationSchema = z.strictObject({
  name: z.string().trim().min(1).max(120).optional(),
  preferenceProfile: preferenceProfileKeySchema.optional(),
})

const PROVISIONING_ROLES = new Set(['super-admin', 'admin'])
const CONFLICT_CODES = new Set([
  'organization/slug-taken',
  'organization/already-exists',
  'organization/duplicate-slug',
])

export async function POST(request: NextRequest) {
  const session = await getAuthSession()
  if (!isSignedSession(session))
    return apiJson({ error: 'Unauthorized.' }, { status: 401 })

  const body = await request.json().catch(() => null)
  const parsed = organizationSchema.safeParse(body)
  if (!parsed.success)
    return apiJson({ error: 'Enter an organization name.' }, { status: 422 })

  const platform = await getPlatformClient()
  const memberships = await platform.memberships.listRouting({
    userId: session.user.id,
    status: 'active',
  })

  if (memberships.error) {
    Sentry.captureMessage('Projects onboarding: routing memberships failed', {
      level: 'error',
      tags: { category: 'platform_client', goal: 'crm_onboarding' },
      extra: {
        errorCode: memberships.error.code ?? null,
        userId: session.user.id,
      },
    })
    return apiJson(
      { error: 'We could not reach 876 to verify your account.' },
      { status: 503 }
    )
  }

  const cookieStore = await cookies()
  const activeOrgId = cookieStore.get('crm_active_org')?.value
  const usable = memberships.data.data.filter(
    (membership) =>
      membership.status === 'active' &&
      membership.organization.status === 'active'
  )
  const existing =
    (activeOrgId
      ? usable.find((membership) => membership.organization.id === activeOrgId)
      : undefined) ??
    usable.find(
      (membership) => membership.organization.id === session.user.orgId
    ) ??
    usable[0]

  let organizationId = existing?.organization.id
  // Provisioning profile selection is for a newly created workspace only.
  // Adding the app to an existing organization keeps its established policy.
  const preferenceProfile = existing ? undefined : parsed.data.preferenceProfile

  if (existing && !PROVISIONING_ROLES.has(existing.role))
    return apiJson(
      { error: 'Only an owner or admin can add 876 Projects.' },
      { status: 403 }
    )

  if (!organizationId) {
    if (!parsed.data.name)
      return apiJson({ error: 'Enter an organization name.' }, { status: 422 })

    const organization = await platform.organizations.create({
      creatorUserId: session.user.id,
      name: parsed.data.name,
    })
    if (organization.error) {
      const status = CONFLICT_CODES.has(organization.error.code) ? 409 : 502
      return apiJson(
        { error: organization.error.message },
        { status, code: organization.error.code }
      )
    }

    organizationId = organization.data.id
  }

  const subscription = await platform.subscriptions.create(organizationId, {
    appSlug: PROJECTS_APP_SLUG,
  })
  if (subscription.error) {
    Sentry.captureMessage(
      'Projects onboarding: subscription activation failed',
      {
        level: 'error',
        tags: { category: 'platform_client', goal: 'crm_onboarding' },
        extra: {
          errorCode: subscription.error.code,
          organizationId,
          userId: session.user.id,
        },
      }
    )
    return apiJson(
      {
        error: subscription.error.message || 'Failed to activate 876 Projects.',
      },
      { status: 502, code: subscription.error.code }
    )
  }

  const tenant = await projects.tenants.ensure(organizationId, {
    onboarding: true,
    ...(preferenceProfile ? { preferenceProfile } : {}),
  })

  if (tenant.error) {
    Sentry.captureMessage('Projects onboarding: tenant provisioning failed', {
      level: 'error',
      tags: { category: 'projects_api', goal: 'projects_onboarding' },
      extra: {
        organizationId,
        userId: session.user.id,
        errorCode: tenant.error.code,
      },
    })
    return apiJson(
      { error: '876 Projects could not finish preparing this workspace.' },
      { status: 502, code: 'projects/tenant-provisioning-failed' }
    )
  }

  return apiJson({
    data: {
      object: 'onboarding_completion',
      organization_id: organizationId,
      access_status: 'active',
    },
  })
}
