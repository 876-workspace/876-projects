import Link from 'next/link'

import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

export const metadata = { title: 'Workflows' }

export default async function WorkflowsPage() {
  await requireAppPermission('settings.edit')
  const { orgId } = await requireProjectsContext()
  const result = await projects.workItemTypes.list(orgId)
  const types = result.data?.data ?? []

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ProjectsPageHeader
        title="Workflows"
        description="Each work item type has a blueprint: the transitions its states allow. Until the first transition is added, every state change stays allowed."
      />
      {result.error ? (
        <ProjectsNotice
          title="Work item types could not be loaded"
          description={result.error.message}
        />
      ) : null}
      <ProjectsTableCard
        title="Workflows"
        footer={`${types.length} types in this view`}
      >
        {types.length === 0 && !result.error ? (
          <p className="text-fg-muted py-12 text-center text-[12.5px]">
            No work item types yet
          </p>
        ) : (
          <ul className="divide-line divide-y">
            {types.map((type) => (
              <li
                key={type.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <span className="text-fg text-[12.5px] font-medium">
                  {type.name}
                </span>
                <Link
                  href={`/settings/workflows/${encodeURIComponent(type.id)}`}
                  className="focus-visible:outline-info rounded-sm text-[12px] font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  Edit blueprint
                </Link>
              </li>
            ))}
          </ul>
        )}
      </ProjectsTableCard>
    </div>
  )
}
