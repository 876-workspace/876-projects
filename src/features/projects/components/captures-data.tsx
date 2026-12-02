import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { DevelopCapture } from './develop-capture.js'
import { Badge } from '@/design-system/primitives/badge'
import type { StatusTone } from '@/features/projects/status-tones'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
} from '@/design-system/data/card'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { Empty, EmptyHeader, EmptyTitle } from '@/design-system/data/empty'
import { Callout } from '@/design-system/data/callout'

function captureTone(status: string): StatusTone {
  if (status === 'promoted') return 'positive'
  if (status === 'discarded') return 'neutral'
  return 'info'
}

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
  const columns = [
    { key: 'idea', header: 'Idea' },
    ...(!foldStatus ? [{ key: 'status', header: 'Status' }] : []),
    { key: 'hint', header: 'Project hint' },
  ]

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
          <div className="hidden min-w-0 md:block">
            <Table data-phone="table">
              <TableCaption className="sr-only">Inbox captures</TableCaption>
              <TableHeader>
                <TableRow>
                  {columns.map((column) => (
                    <TableHead key={column.key}>{column.header}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {captures.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={columns.length} className="py-8">
                      <Empty>
                        <EmptyHeader>
                          <EmptyTitle>No captures</EmptyTitle>
                        </EmptyHeader>
                      </Empty>
                    </TableCell>
                  </TableRow>
                ) : (
                  captures.map((capture) => (
                    <TableRow key={capture.id}>
                      <TableCell className="whitespace-normal">
                        <span className="text-fg text-body block font-medium">
                          {capture.title}
                        </span>
                        {canEdit && capture.status === 'inbox' ? (
                          <DevelopCapture
                            captureId={capture.id}
                            projectId={capture.projectId}
                            projects={options}
                          />
                        ) : null}
                      </TableCell>
                      {!foldStatus ? (
                        <TableCell>
                          <Badge
                            variant="dot"
                            tone={captureTone(capture.status)}
                          >
                            {capture.status}
                          </Badge>
                        </TableCell>
                      ) : null}
                      <TableCell className="text-fg-muted text-caption font-mono">
                        {capture.projectId ?? '—'}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          <div className="md:hidden">
            {captures.length === 0 ? (
              <p className="text-fg-muted text-small py-8 text-center">
                No captures
              </p>
            ) : (
              <ul className="divide-divider divide-y">
                {captures.map((capture) => (
                  <li key={capture.id} className="px-4 py-3">
                    <p className="text-fg text-[0.9375rem] font-medium">
                      {capture.title}
                    </p>
                    <p className="text-fg-muted mt-0.5 line-clamp-2 text-xs">
                      {capture.body ?? capture.status}
                    </p>
                    {!foldStatus ? (
                      <div className="mt-1.5">
                        <Badge variant="dot" tone={captureTone(capture.status)}>
                          {capture.status}
                        </Badge>
                      </div>
                    ) : null}
                    {canEdit && capture.status === 'inbox' ? (
                      <DevelopCapture
                        captureId={capture.id}
                        projectId={capture.projectId}
                        projects={options}
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </CardContent>
        <CardFooter className="text-fg-muted text-caption">
          {`${captures.length} ${captures.length === 1 ? 'capture' : 'captures'} in this view`}
        </CardFooter>
      </Card>
    </div>
  )
}
