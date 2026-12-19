import Link from 'next/link'

import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { PageTitle } from '@/design-system/layout/page'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'

export const metadata = { title: 'Workflows' }

export default async function WorkflowsPage() {
  await requireAppPermission('settings.edit')
  const { orgId } = await requireProjectsContext()
  const result = await projects.workItemTypes.list(orgId)
  const types = result.data?.data ?? []

  return (
    <div className="flex min-w-0 flex-col">
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Workflows</PageTitle>
          <p className="sr-only">Each work item type has a blueprint: the transitions its states allow. Until the first transition is added, every state change stays allowed.</p>
        </PageHeader.Title>
      </PageHeader.Root>
      <div className="flex min-w-0 flex-col gap-4">
        {result.error ? (
          <Callout
            tone="negative"
            role="alert"
            label="Work item types could not be loaded"
          >
            {result.error.message}
          </Callout>
        ) : null}
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Workflows
            </CardTitle>
          </CardHeader>
          <CardContent>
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
          </CardContent>
          <CardFooter className="text-fg-muted text-caption">
            {`${types.length} types in this view`}
          </CardFooter>
        </Card>
      </div>
    </div>
  )
}
