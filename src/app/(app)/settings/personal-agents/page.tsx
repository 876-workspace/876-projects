import { Suspense } from 'react'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { PreferenceForm } from '@/features/preferences/preference-form'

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
      <ProjectsPageHeader
        title="Your agent settings"
        description="Personal choices within what your organization allows."
      />
      {error ? (
        <ProjectsNotice
          title="Preference could not be saved"
          description={error}
        />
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
      <ProjectsNotice
        title="Settings could not be loaded"
        description={defsResult.error.message}
      />
    )
  }

  if (valsResult.error) {
    return (
      <ProjectsNotice
        title="Settings could not be loaded"
        description={valsResult.error.message}
      />
    )
  }

  return (
    <PreferenceForm
      definitions={defsResult.data}
      values={valsResult.data}
      scope={{ type: 'user', id: userId }}
      canEdit={true}
      returnTo="/settings/personal-agents"
    />
  )
}
