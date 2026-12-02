import type { ProjectTemplateVersion } from '@876/projects/contracts'
import { formatDay } from '@/features/finance/format-money'

import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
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

export function TemplateVersionTable({
  versions,
}: {
  versions: readonly ProjectTemplateVersion[]
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Versions</CardTitle>
      </CardHeader>
      <CardContent className="px-0">
        <Table>
          <TableCaption className="sr-only">Template versions</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>Version</TableHead>
              <TableHead>Created</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {versions.length === 0 ? (
              <TableRow>
                <TableCell colSpan={2} className="py-8">
                  <Empty>
                    <EmptyHeader>
                      <EmptyTitle>No versions</EmptyTitle>
                    </EmptyHeader>
                  </Empty>
                </TableCell>
              </TableRow>
            ) : (
              versions.map((version) => (
                <TableRow key={version.id}>
                  <TableCell className="text-fg text-small tabular-nums">
                    {`v${version.version}`}
                  </TableCell>
                  <TableCell className="text-fg-muted text-caption whitespace-nowrap">
                    {formatDay(version.createdAt)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </CardContent>
      <CardFooter className="text-fg-muted text-caption">
        {`${versions.length} versions in this view`}
      </CardFooter>
    </Card>
  )
}
