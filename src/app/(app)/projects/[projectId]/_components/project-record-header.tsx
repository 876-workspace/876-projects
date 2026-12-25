import { notFound } from 'next/navigation'

import { SubscribeButton } from '@/features/collaboration/components/subscribe-button'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { ProjectAppearance } from '@/features/projects/components/project-appearance'
import { ProjectHeader } from '@/features/projects/overview/project-header'
import { RecordStepper } from '@/features/records/record-stepper'
import { loadProject } from '@/lib/records/loaders'

import {
  projectQuickActions,
  projectRecordActions,
} from '../_lib/project-actions'

/** The project's header, drawn by its layout. */
export async function ProjectRecordHeader({
  orgId,
  projectId,
  canEdit,
  canViewIssues,
}: {
  orgId: string
  projectId: string
  canEdit: boolean
  canViewIssues: boolean
}) {
  const result = await loadProject(orgId, decodeURIComponent(projectId))
  if (result.error?.code === 'projects/project-not-found') notFound()
  // The page under this says why the project could not be read.
  if (result.error || !result.data) return null
  const project = result.data
  const members = await loadMemberLabels(orgId)
  return (
    <>
      <RecordStepper
        resource="projects.projects"
        recordId={project.id}
        basePath="/projects"
        listLabel="Projects"
        noun="project"
      />
      <ProjectHeader
        project={project}
        canEdit={canEdit}
        memberLabels={members.labels}
        actions={projectRecordActions({ id: project.id, canEdit })}
        quickActions={projectQuickActions({ id: project.id, canViewIssues })}
        controls={
          <>
            <SubscribeButton subjectType="project" subjectId={project.id} />
            {canEdit ? <ProjectAppearance project={project} /> : null}
          </>
        }
      />
    </>
  )
}
