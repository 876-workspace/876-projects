import { Suspense } from 'react'
import { PERSONAL_THEME_KEY } from '@876/projects/preferences'
import {
  CALENDAR_PREFERENCES_KEY,
  INTERACTION_PREFERENCES_KEY,
  ISSUE_FAVORITES_KEY,
} from '@876/projects/preferences'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import {
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { PreferenceForm } from '@/features/preferences/preference-form'
import { Callout } from '@/design-system/data/callout'

export const metadata = { title: 'Your agent settings' }

export default async function PersonalAgentsSettingsPage({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string }>
}) {
  await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const { error } = (await searchParams) ?? {}

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageHeader>
        <PageTitle>Your agent settings</PageTitle>
        <PageDescription>
          Personal choices within what your organization allows.
        </PageDescription>
      </PageHeader>
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Preference could not be saved"
        >
          {error}
        </Callout>
      ) : null}
      <Suspense fallback={null}>
        <PersonalAgentsSettingsData orgId={orgId} userId={userId} />
      </Suspense>
    </div>
  )
}

async function PersonalAgentsSettingsData({
  orgId,
  userId,
}: {
  orgId: string
  userId: string
}) {
  const [defsResult, valsResult] = await Promise.all([
    projects.preferences.definitions(orgId),
    projects.preferences.list(orgId, { userId }),
  ])

  if (defsResult.error) {
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Settings could not be loaded"
      >
        {defsResult.error.message}
      </Callout>
    )
  }

  if (valsResult.error) {
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Settings could not be loaded"
      >
        {valsResult.error.message}
      </Callout>
    )
  }

  return (
    <PreferenceForm
      definitions={defsResult.data.filter(
        (definition) =>
          definition.key !== CALENDAR_PREFERENCES_KEY &&
          definition.key !== INTERACTION_PREFERENCES_KEY &&
          definition.key !== ISSUE_FAVORITES_KEY &&
          definition.key !== PERSONAL_THEME_KEY &&
          definition.group !== 'appearance',
      )}
      values={valsResult.data.preferences}
      scope={{ type: 'user', id: userId }}
      canEdit={true}
      returnTo="/settings/personal-agents"
    />
  )
}
