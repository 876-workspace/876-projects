import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { AttachmentsData } from '@/features/projects/components/attachments-data'
import { TaskListForm } from '@/features/projects/components/task-list-form'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { listProjectMilestones } from '@/lib/work-structure-data'

export async function EditTaskListData({
  orgId,
  userId,
  taskListId,
  canEdit,
}: {
  orgId: string
  userId: string
  taskListId: string
  canEdit: boolean
}) {
  const [taskListResult, projectList, members] = await Promise.all([
    projects.taskLists.retrieve(orgId, taskListId),
    projects.projects.list(orgId, { limit: 100 }),
    loadMemberLabels(orgId),
  ])

  if (taskListResult.error?.code === 'projects/task-list-not-found') notFound()
  if (taskListResult.error || !taskListResult.data)
    return (
      <ProjectsNotice
        title="The task list could not be loaded"
        description={
          taskListResult.error?.message ?? 'The task list could not be loaded.'
        }
      />
    )

  const projectItems = projectList.data?.data ?? []
  const milestoneResults = await listProjectMilestones(orgId, projectItems)
  const loadError = [
    projectList.error,
    members.error,
    ...milestoneResults.map((result) => result.error),
  ].find(Boolean)

  return (
    <div className="space-y-4">
      {loadError ? (
        <ProjectsNotice
          title="Some task list form data could not be loaded"
          description={loadError.message}
        />
      ) : null}
      <TaskListForm
        mode="edit"
        taskList={taskListResult.data}
        projects={projectItems}
        milestones={milestoneResults.flatMap(
          (result) => result.data?.data ?? []
        )}
        members={Object.entries(members.labels).map(([userId, label]) => ({
          userId,
          label,
        }))}
      />
      <Suspense
        fallback={
          <div className="text-fg-muted text-[12.5px]">
            Loading attachments…
          </div>
        }
      >
        <AttachmentsData
          orgId={orgId}
          userId={userId}
          projectId={taskListResult.data.projectId}
          resourceType="task-list"
          resourceId={taskListResult.data.id}
          canEdit={canEdit}
        />
      </Suspense>
    </div>
  )
}
