import type { ProjectTemplateVersion } from '@876/projects/contracts'
import { formatDay } from '@876/projects-ui/finance/format-money'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'

export function TemplateVersionTable({
  versions,
}: {
  versions: readonly ProjectTemplateVersion[]
}) {
  return (
    <section aria-labelledby="template-versions">
      <h3
        id="template-versions"
        className="text-fg mb-2 text-[13px] font-medium"
      >
        Versions
      </h3>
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
    </section>
  )
}
