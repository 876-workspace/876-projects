import { Suspense } from 'react'
import { canAccess } from '@/lib/auth/access-context'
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

export const metadata = { title: 'Agents & planning' }

export default async function AgentsSettingsPage({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string }>
}) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'settings.view',
  })
  const { orgId } = await requireProjectsContext()
  const { error } = (await searchParams) ?? {}
  const canEdit = canAccess(access, 'settings.edit')

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageHeader>
        <PageTitle>Agents &amp; planning</PageTitle>
        <PageDescription>
          How agents plan, write, delegate and use AI in this organization. Your
          own instructions and repository instructions always come first.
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
        <AgentsSettingsData orgId={orgId} canEdit={canEdit} />
      </Suspense>
    </div>
  )
}

async function AgentsSettingsData({
  orgId,
  canEdit,
}: {
  orgId: string
  canEdit: boolean
}) {
  const [defsResult, valsResult] = await Promise.all([
    projects.preferences.definitions(orgId),
    projects.preferences.list(orgId),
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
      definitions={defsResult.data.filter((definition) => definition.group !== 'module-setup')}
      values={valsResult.data}
      scope={{ type: 'organization', id: orgId }}
      canEdit={canEdit}
      returnTo="/settings/agents"
    />
  )
}
