import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'

type Entry = { value: string; count: number }
export type LinearUnmatched = {
  teams: Entry[]
  states: Entry[]
  people: Entry[]
}

const SECTIONS = [
  { key: 'teams', title: 'Unmatched Teams', label: 'Linear Team' },
  { key: 'states', title: 'Unmatched workflow states', label: 'Linear state' },
  { key: 'people', title: 'Unmatched people', label: 'Linear person (email)' },
] as const

/** What the preview could not match, with the number of rows each gap affects. */
export function LinearUnmatchedSections({
  unmatched,
}: {
  unmatched: LinearUnmatched | null
}) {
  if (!unmatched) return null
  return (
    <>
      {SECTIONS.map((section) => {
        const entries = unmatched[section.key]
        return (
          <ProjectsTableCard
            key={section.key}
            title={section.title}
            footer={`${entries.length} in this view`}
          >
            <ProjectsTable
              caption={section.title}
              columns={[
                { key: 'value', header: section.label },
                { key: 'count', header: 'Rows' },
              ]}
            >
              {entries.length === 0 ? (
                <ProjectsTableEmpty colSpan={2} title="Everything matched" />
              ) : (
                entries.map((entry) => (
                  <tr key={entry.value}>
                    <td className="text-fg text-small">{entry.value}</td>
                    <td className="text-fg text-small text-right tabular-nums">
                      {entry.count}
                    </td>
                  </tr>
                ))
              )}
            </ProjectsTable>
          </ProjectsTableCard>
        )
      })}
    </>
  )
}
