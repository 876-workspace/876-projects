import { notFound } from 'next/navigation'

import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { UpdatesTab } from './updates-tab.js'

/** Every published Update and, with projects.edit, the agent drafts. */
export async function UpdatesTabData({
  orgId,
  projectId,
  canEdit,
}: {
  orgId: string
  projectId: string
  canEdit: boolean
}) {
  const [projectResult, updatesResult, draftsResult, members] =
    await Promise.all([
      projects.projects.retrieve(orgId, projectId),
      projects.statusUpdates.list(orgId, projectId, { limit: 100 }),
      canEdit
        ? projects.statusUpdates.list(orgId, projectId, { drafts: true })
        : Promise.resolve(null),
      loadMemberLabels(orgId),
    ])
  if (projectResult.error?.code === 'projects/project-not-found') notFound()
  const error = updatesResult.error ?? draftsResult?.error
  if (error)
    return (
      <ProjectsNotice
        title="Updates could not be loaded"
        description={error.message}
      />
    )
  // eslint-disable-next-line react-hooks/purity -- request-time capture in Server Component
  const now = Math.floor(Date.now() / 1000)
  return (
    <UpdatesTab
      projectId={projectId}
      canEdit={canEdit}
      updates={updatesResult.data?.data ?? []}
      drafts={draftsResult?.data?.data ?? []}
      memberLabels={members.labels}
      now={now}
    />
  )
}
