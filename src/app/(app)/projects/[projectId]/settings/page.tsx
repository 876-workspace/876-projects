import type { Metadata } from 'next'
import { Suspense } from 'react'

import { ProjectRulesData } from '@/features/guidance/components/project-rules-data'
import { ProjectSettingsData } from '@/features/projects/overview/settings-data'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { PreferenceForm } from '@/features/preferences/preference-form'
import {
  AGENT_TYPES_KEY,
  AgentTypesSection,
} from '@/features/preferences/agent-types-section'
import { ProjectDocsPolicySection } from '@/features/docs/settings/project-docs-policy-section'

import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'
import { Page, PageTitle } from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'
import { SectionHeading } from '@/components/patterns/section'
import { Callout } from '@/design-system/data/callout'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Settings')
}

export default async function ProjectSettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>
  searchParams?: Promise<{ error?: string }>
}) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const { projectId } = await params
  const { error } = (await searchParams) ?? {}

  return (
    <Page>
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <PageTitle>Settings</PageTitle>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <ProjectSettingsData
          orgId={orgId}
          userId={userId}
          projectId={projectId}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
      <section className="mt-8 flex flex-col gap-4">
        <SectionHeading title="Agents & planning" />
        {error ? (
          <Callout
            tone="negative"
            role="alert"
            label="Preference could not be saved"
          >
            {error}
          </Callout>
        ) : null}
        <Suspense fallback={<Skeleton className="h-64" />}>
          <ProjectPreferencesSection
            orgId={orgId}
            projectId={projectId}
            canEdit={canAccess(access, 'settings.edit')}
          />
        </Suspense>
      </section>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <ProjectDocsPolicySection
          orgId={orgId}
          projectId={projectId}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
      <section className="mt-8 flex flex-col gap-4">
        <SectionHeading title="Rules and skills" />
        <Suspense fallback={<Skeleton className="h-64" />}>
          <ProjectRulesData
            orgId={orgId}
            projectId={projectId}
            canEdit={canAccess(access, 'settings.edit')}
          />
        </Suspense>
      </section>
    </Page>
  )
}

async function ProjectPreferencesSection({
  orgId,
  projectId,
  canEdit,
}: {
  orgId: string
  projectId: string
  canEdit: boolean
}) {
  const [defsResult, valsResult] = await Promise.all([
    projects.preferences.definitions(orgId),
    projects.preferences.list(orgId, { projectId }),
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

  const scope = { type: 'project' as const, id: projectId, projectId }
  return (
    <div className="flex flex-col gap-6">
      <PreferenceForm
        definitions={defsResult.data.filter(
          (definition) => definition.key !== AGENT_TYPES_KEY
        )}
        values={valsResult.data}
        scope={scope}
        canEdit={canEdit}
        returnTo={`/projects/${projectId}/settings`}
      />
      <AgentTypesSection
        resolved={valsResult.data.find(
          (value) => value.key === AGENT_TYPES_KEY
        )}
        scope={scope}
        canEdit={canEdit}
        returnTo={`/projects/${projectId}/settings`}
      />
    </div>
  )
}
