import Link from 'next/link'

import { formatDay } from '@/features/finance/format-money'
import type { CustomModule } from '@/features/custom-modules/types'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsTableRow } from '@/design-system/data/projects-table-row'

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
  const columns = [
    { key: 'name', header: 'Name' },
    ...(!foldScope ? [{ key: 'scope', header: 'Scope' }] : []),
    { key: 'fields', header: 'Fields' },
    { key: 'records', header: 'Records' },
    { key: 'updated', header: 'Updated' },
  ]
  return (
    <ProjectsTableCard
      title="Custom modules"
      description={
        foldScope && modules[0]
          ? `All ${formatScope(modules[0].scope).toLowerCase()} scope`
          : undefined
      }
      footer={`${modules.length} ${modules.length === 1 ? 'module' : 'modules'} in this view`}
    >
      <ProjectsTable caption="Custom modules" columns={columns}>
        {modules.length === 0 ? (
          <ProjectsTableEmpty colSpan={columns.length} title={EMPTY_TITLE} />
        ) : (
          modules.map((module) => (
            <ProjectsTableRow
              key={module.id}
              href={moduleHref(hrefBase, module.id)}
            >
              <td>
                <Link
                  className="text-fg focus-visible:outline-info text-body rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  href={moduleHref(hrefBase, module.id)}
                >
                  {module.pluralName}
                </Link>
                <p className="text-fg-muted text-caption mt-0.5 font-mono">
                  {module.key}
                </p>
              </td>
              {!foldScope ? (
                <td className="text-fg-muted text-small">
                  {formatScope(module.scope)}
                </td>
              ) : null}
              <td className="text-fg-body text-small tabular-nums">
                {module.fieldCount}{' '}
                {module.fieldCount === 1 ? 'field' : 'fields'}
              </td>
              <td className="text-fg-body text-small tabular-nums">
                {module.recordCount}{' '}
                {module.recordCount === 1 ? 'record' : 'records'}
              </td>
              <td className="text-fg-muted text-caption whitespace-nowrap">
                {formatDay(module.updatedAt)}
              </td>
            </ProjectsTableRow>
          ))
        )}
      </ProjectsTable>
    </ProjectsTableCard>
  )
}
