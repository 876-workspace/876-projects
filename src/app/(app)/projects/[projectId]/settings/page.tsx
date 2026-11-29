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
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { PreferenceForm } from '@/features/preferences/preference-form'

import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'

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
    <div className="projects-page">
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <h1 className="projects-page-title">Settings</h1>
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <ProjectSettingsData
          orgId={orgId}
          userId={userId}
          projectId={projectId}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
      <section className="mt-8 flex flex-col gap-4">
        <ProjectsSectionHeading title="Agents & planning" />
        {error ? (
          <ProjectsNotice
            title="Preference could not be saved"
            description={error}
          />
        ) : null}
        <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
          <ProjectPreferencesSection
            orgId={orgId}
            projectId={projectId}
            canEdit={canAccess(access, 'settings.edit')}
          />
        </Suspense>
      </section>
      <section className="mt-8 flex flex-col gap-4">
        <ProjectsSectionHeading title="Rules and skills" />
        <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
          <ProjectRulesData
            orgId={orgId}
            projectId={projectId}
            canEdit={canAccess(access, 'settings.edit')}
          />
        </Suspense>
      </section>
    </div>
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
      scope={{ type: 'project', id: projectId, projectId }}
      canEdit={canEdit}
      returnTo={`/projects/${projectId}/settings`}
    />
  )
}
