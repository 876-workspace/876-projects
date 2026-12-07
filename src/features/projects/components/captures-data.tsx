import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
} from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'
import { CapturesTable, type CaptureRow } from './captures-table'

export async function CapturesData({
  status,
  canEdit = false,
}: {
  status?: 'inbox' | 'promoted' | 'discarded'
  canEdit?: boolean
}) {
  const { orgId } = await requireProjectsContext()
  const result = await projects.captures.list(orgId, status ? { status } : {})
  const captures = result.data?.data ?? []
  const projectOptions = canEdit
    ? await projects.projects.list(orgId, { limit: 100 })
    : null
  if (projectOptions?.error)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Projects could not be loaded"
      >
        {projectOptions.error.message}
      </Callout>
    )
  const options =
    projectOptions?.data?.data.map((project) => ({
      id: project.id,
      name: project.name,
    })) ?? []

  const uniqueStatuses = new Set(captures.map((capture) => capture.status))
  const foldStatus =
    Boolean(status) || (captures.length >= 2 && uniqueStatuses.size === 1)

  const tableRows: CaptureRow[] = captures.map((capture) => ({
    id: capture.id,
    title: capture.title,
    body: capture.body ?? null,
    status: capture.status,
    projectId: capture.projectId ?? null,
  }))

  return (
    <div className="flex flex-col gap-3">
      {result.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some inbox data could not be loaded"
        >
          {result.error.message}
        </Callout>
      ) : null}
      <Card aria-label="Inbox">
        <CardHeader>
          <CardDescription>
            {foldStatus && captures[0]
              ? `All ${captures[0].status}`
              : 'Captured ideas waiting to become work.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <CapturesTable
            captures={tableRows}
            options={options}
            foldStatus={foldStatus}
            canEdit={canEdit}
          />
        </CardContent>
        <CardFooter className="text-fg-muted text-caption">
          {`${captures.length} ${captures.length === 1 ? 'capture' : 'captures'} in this view`}
        </CardFooter>
      </Card>
    </div>
  )
}
