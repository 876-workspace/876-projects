import type { ProjectTemplateVersion } from '@876/projects/contracts'
import { formatDay } from '@876/projects-ui/finance/format-money'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'

export function TemplateVersionTable({
  versions,
}: {
  versions: readonly ProjectTemplateVersion[]
}) {
  return (
    <ProjectsTableCard
      title="Versions"
      footer={`${versions.length} versions in this view`}
    >
      <ProjectsTable
        caption="Template versions"
        columns={[
          { key: 'version', header: 'Version' },
          { key: 'created', header: 'Created' },
        ]}
      >
        {versions.length === 0 ? (
          <ProjectsTableEmpty colSpan={2} title="No versions" />
        ) : (
          versions.map((version) => (
            <tr key={version.id}>
              <td className="text-fg text-[12.5px] tabular-nums">
                {`v${version.version}`}
              </td>
              <td className="text-fg-muted text-[11.5px] whitespace-nowrap">
                {formatDay(version.createdAt)}
              </td>
            </tr>
          ))
        )}
      </ProjectsTable>
    </ProjectsTableCard>
  )
}
