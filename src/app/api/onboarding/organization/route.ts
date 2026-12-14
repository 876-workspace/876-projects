import 'server-only'

import { createHash } from 'node:crypto'
import { setActiveOrganization } from '@/lib/auth/active-organization-cookie'
import { isLocalIdentity } from '@/lib/configuration'
import { preferenceProfileKeySchema } from '@876/projects/preferences'
import { apiJson } from '@876/projects/shared/core/api'
import * as Sentry from '@sentry/nextjs'
import { cookies } from 'next/headers'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { getPlatformClient } from '@/lib/clients/platform'
import { getAuthSession, isSignedSession } from '@/lib/auth/session'
import { isAccountUsable } from '@/lib/auth/account-validity'
import { normalizeOrgRole } from '@/lib/auth/roles'
import { PROJECTS_APP_SLUG } from '@/lib/projects-app'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

const organizationName = z.string().trim().min(1).max(120)
const organizationSchema = z.union([
  z.strictObject({
    name: organizationName.optional(),
    preferenceProfile: preferenceProfileKeySchema.optional(),
  }),
  z.strictObject({
    name: organizationName,
    action: z.literal('create-new'),
    requestId: z.uuid(),
    preferenceProfile: preferenceProfileKeySchema.optional(),
  }),
])

function slugForWorkspace(
  name: string,
  userId: string,
  requestId: string
): string {
  const namePrefix =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 28) || 'workspace'
  const suffix = createHash('sha256')
    .update(JSON.stringify([userId, requestId]))
    .digest('hex')
    .slice(0, 20)
  return `${namePrefix}-${suffix}`
}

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

  const createNew = 'action' in parsed.data ? parsed.data : null
  if (
    createNew &&
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !==
      'application/json'
  )
    return apiJson(
      { error: 'Send this workspace request as JSON.' },
      { status: 415 }
    )
  if (createNew && isLocalIdentity())
    return apiJson(
      { error: 'This standalone installation has one workspace.' },
      { status: 403 }
    )

  if (createNew && !(await isAccountUsable(session.user.id)))
    return apiJson(
      { error: 'This account cannot create a workspace.' },
      { status: 403 }
    )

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
  const slug = createNew
    ? slugForWorkspace(createNew.name, session.user.id, createNew.requestId)
    : null
  const existing = slug
    ? // Only an exact, server-derived slug and an active membership can resume creation.
      usable.find((membership) => membership.organization.slug === slug)
    : ((activeOrgId
        ? usable.find(
            (membership) => membership.organization.id === activeOrgId
          )
        : undefined) ??
      usable.find(
        (membership) => membership.organization.id === session.user.orgId
      ) ??
      usable[0])

  let organizationId = existing?.organization.id
  // Provisioning profile selection is for a newly created workspace only.
  // Adding the app to an existing organization keeps its established policy.
  const preferenceProfile = existing ? undefined : parsed.data.preferenceProfile

  if (existing && !PROVISIONING_ROLES.has(normalizeOrgRole(existing.role)))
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
      ...(slug ? { slug } : {}),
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

  const current =
    createNew && existing
      ? await platform.subscriptions.retrieve({
          organizationId,
          appSlug: PROJECTS_APP_SLUG,
        })
      : null
  if (current?.error && current.error.code !== 'subscription/not-found')
    return apiJson(
      {
        error:
          'Could not check this workspace’s Projects access. Retry to resume setup.',
      },
      { status: 503 }
    )
  if (current?.data && !['active', 'trialing'].includes(current.data.status))
    return apiJson(
      { error: 'This workspace’s Projects subscription is not active.' },
      { status: 409 }
    )

  const subscription = current?.data
    ? current
    : await platform.subscriptions.create(organizationId, {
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

  if (createNew && !['active', 'trialing'].includes(subscription.data.status))
    return apiJson(
      {
        error:
          'The workspace was created, but Projects access is not active yet. Retry to resume setup.',
      },
      { status: 409 }
    )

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

  if (createNew) setActiveOrganization(cookieStore, organizationId)

  return apiJson({
    data: {
      object: 'onboarding_completion',
      organization_id: organizationId,
      access_status: 'active',
    },
  })
}
