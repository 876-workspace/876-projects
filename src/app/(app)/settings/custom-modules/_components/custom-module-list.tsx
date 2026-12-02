import Link from 'next/link'

import { formatDay } from '@/features/finance/format-money'
import type { CustomModule } from '@/features/custom-modules/types'

import {
  Card,
  CardContent,
  CardDescription,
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

const EMPTY_TITLE = 'No custom modules yet'

function moduleHref(hrefBase: string, moduleId: string): string {
  return `${hrefBase.replace(/\/$/, '')}/${encodeURIComponent(moduleId)}`
}

function formatScope(scope: CustomModule['scope']): string {
  return scope === 'org' ? 'Organization' : 'Project'
}

/** Projects-owned custom module list: one quiet responsive table. */
export function ProjectsCustomModuleList({
  modules,
  hrefBase,
}: {
  modules: readonly CustomModule[]
  hrefBase: string
}) {
  const uniqueScopes = new Set(modules.map((m) => m.scope))
  const foldScope = modules.length >= 2 && uniqueScopes.size === 1
  const colCount = foldScope ? 4 : 5
  return (
    <Card>
      <CardHeader>
        <CardTitle>Custom modules</CardTitle>
        {foldScope && modules[0] ? (
          <CardDescription>
            {`All ${formatScope(modules[0].scope).toLowerCase()} scope`}
          </CardDescription>
        ) : null}
      </CardHeader>
      <CardContent className="px-0">
        <Table>
          <TableCaption className="sr-only">Custom modules</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              {!foldScope ? <TableHead>Scope</TableHead> : null}
              <TableHead>Fields</TableHead>
              <TableHead>Records</TableHead>
              <TableHead>Updated</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {modules.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={colCount}
                  className="text-fg-muted py-12 text-center"
                >
                  {EMPTY_TITLE}
                </TableCell>
              </TableRow>
            ) : (
              modules.map((module) => (
                <TableRow key={module.id}>
                  <TableCell>
                    <Link
                      className="text-fg focus-visible:outline-info text-body rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                      href={moduleHref(hrefBase, module.id)}
                    >
                      {module.pluralName}
                    </Link>
                    <p className="text-fg-muted text-caption mt-0.5 font-mono">
                      {module.key}
                    </p>
                  </TableCell>
                  {!foldScope ? (
                    <TableCell className="text-fg-muted text-small">
                      {formatScope(module.scope)}
                    </TableCell>
                  ) : null}
                  <TableCell className="text-fg-body text-small tabular-nums">
                    {module.fieldCount}{' '}
                    {module.fieldCount === 1 ? 'field' : 'fields'}
                  </TableCell>
                  <TableCell className="text-fg-body text-small tabular-nums">
                    {module.recordCount}{' '}
                    {module.recordCount === 1 ? 'record' : 'records'}
                  </TableCell>
                  <TableCell className="text-fg-muted text-caption whitespace-nowrap">
                    {formatDay(module.updatedAt)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </CardContent>
      <CardFooter className="text-fg-muted text-caption border-t">
        {`${modules.length} ${modules.length === 1 ? 'module' : 'modules'} in this view`}
      </CardFooter>
    </Card>
  )
}
