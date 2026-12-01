import Link from 'next/link'

import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { Callout } from '@/design-system/data/callout'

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
        <Callout
          tone="negative"
          role="alert"
          label="Work item types could not be loaded"
        >
          {result.error.message}
        </Callout>
      ) : null}
      <ProjectsTableCard
        title="Workflows"
        footer={`${types.length} types in this view`}
      >
        {types.length === 0 && !result.error ? (
          <p className="text-fg-muted text-small py-12 text-center">
            No work item types yet
          </p>
        ) : (
          <ul className="divide-line divide-y">
            {types.map((type) => (
              <li
                key={type.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <span className="text-fg text-small font-medium">
                  {type.name}
                </span>
                <Link
                  href={`/settings/workflows/${encodeURIComponent(type.id)}`}
                  className="focus-visible:outline-info text-caption rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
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
