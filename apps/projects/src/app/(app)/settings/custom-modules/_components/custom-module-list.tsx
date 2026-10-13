import Link from 'next/link'

import { formatDay } from '@876/projects-ui/finance/format-money'
import type { CustomModule } from '@876/projects-ui/custom-modules/types'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { StatusDot } from '@/design-system/data/status-dot'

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
  return (
    <ProjectsTableCard
      title="Custom modules"
      footer={`${modules.length} modules in this view`}
    >
      <ProjectsTable
        caption="Custom modules"
        columns={[
          { key: 'name', header: 'Name' },
          { key: 'scope', header: 'Scope' },
          { key: 'fields', header: 'Fields' },
          { key: 'records', header: 'Records' },
          { key: 'updated', header: 'Updated' },
        ]}
      >
        {modules.length === 0 ? (
          <ProjectsTableEmpty colSpan={5} title={EMPTY_TITLE} />
        ) : (
          modules.map((module) => (
            <tr key={module.id}>
              <td>
                <Link
                  className="text-fg focus-visible:outline-info rounded-sm text-[12.5px] font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  href={moduleHref(hrefBase, module.id)}
                >
                  {module.pluralName}
                </Link>
                <p className="text-fg-muted mt-0.5 font-mono text-[11.5px]">
                  {module.key}
                </p>
              </td>
              <td>
                <StatusDot tone="neutral">
                  {formatScope(module.scope)}
                </StatusDot>
              </td>
              <td className="text-fg text-[12.5px] tabular-nums">
                {module.fieldCount}{' '}
                {module.fieldCount === 1 ? 'field' : 'fields'}
              </td>
              <td className="text-fg text-[12.5px] tabular-nums">
                {module.recordCount}{' '}
                {module.recordCount === 1 ? 'record' : 'records'}
              </td>
              <td className="text-fg-muted text-[11.5px] whitespace-nowrap">
                {formatDay(module.updatedAt)}
              </td>
            </tr>
          ))
        )}
      </ProjectsTable>
    </ProjectsTableCard>
  )
}
