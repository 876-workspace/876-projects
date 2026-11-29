import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/components/table'
import Link from 'next/link'

import { formatDay } from '../finance/format-money.js'
import {
  avatarTone,
  MobileList,
  MobileListCell,
  MobileListEmpty,
} from '../projects/mobile-list.js'
import type { CustomModule } from './types.js'

export type CustomModuleListProps = {
  modules: readonly CustomModule[]
  hrefBase: string
}

const LINK_CLASS = 'text-body font-medium text-fg hover:underline'

const EMPTY_TITLE = 'No custom modules yet'

function moduleHref(hrefBase: string, moduleId: string): string {
  return `${hrefBase.replace(/\/$/, '')}/${encodeURIComponent(moduleId)}`
}

function formatScope(scope: CustomModule['scope']): string {
  return scope === 'org' ? 'Organization' : 'Project'
}

export function CustomModuleList({ modules, hrefBase }: CustomModuleListProps) {
  return (
    <>
      <MobileList>
        {modules.length === 0 ? (
          <MobileListEmpty>{EMPTY_TITLE}</MobileListEmpty>
        ) : (
          modules.map((module) => (
            <MobileListCell
              key={module.id}
              href={moduleHref(hrefBase, module.id)}
              label={`View module ${module.pluralName}`}
              avatar={module.pluralName.slice(0, 2).toUpperCase()}
              avatarClassName={avatarTone(module.id)}
              title={module.pluralName}
              subtitle={`${formatScope(module.scope)} · ${module.fieldCount} ${module.fieldCount === 1 ? 'field' : 'fields'}`}
              meta={`${module.recordCount} ${module.recordCount === 1 ? 'record' : 'records'}`}
            />
          ))
        )}
      </MobileList>
      <div className="ds-card hidden w-full overflow-hidden sm:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Scope</TableHead>
              <TableHead>Fields</TableHead>
              <TableHead>Records</TableHead>
              <TableHead>Updated</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {modules.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="p-0">
                  <p className="text-fg-muted px-5 py-10 text-center text-sm">
                    {EMPTY_TITLE}
                  </p>
                </TableCell>
              </TableRow>
            ) : (
              modules.map((module) => (
                <TableRow key={module.id} className="transition-colors">
                  <TableCell>
                    <Link
                      className={LINK_CLASS}
                      href={moduleHref(hrefBase, module.id)}
                    >
                      {module.pluralName}
                    </Link>
                    <p className="text-fg-muted mt-0.5 font-mono text-xs">
                      {module.key}
                    </p>
                  </TableCell>
                  <TableCell className="text-fg-muted text-small">
                    {formatScope(module.scope)}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {module.fieldCount}{' '}
                    {module.fieldCount === 1 ? 'field' : 'fields'}
                  </TableCell>
                  <TableCell className="tabular-nums">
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
      </div>
    </>
  )
}
