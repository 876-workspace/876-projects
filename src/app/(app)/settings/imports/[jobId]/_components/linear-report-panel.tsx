import type { LinearReport } from '@876/projects/integration'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'

const LABELS: Record<keyof LinearReport['entities'], string> = {
  issues: 'Issues',
  relations: 'Parents and relations',
  projectTeams: 'Project Teams',
  initiatives: 'Initiatives',
  initiativeProjects: 'Initiative Projects',
  milestones: 'Milestones (Goals)',
  comments: 'Comments',
  attachments: 'Attachments',
}

/** Reconciliation per entity type, with the reason and source id of everything that did not import cleanly. */
export function LinearReportPanel({
  jobId,
  report,
}: {
  jobId: string
  report: LinearReport | null
}) {
  const base = `/api/import-jobs/${encodeURIComponent(jobId)}/linear/report`
  const entries = report
    ? (Object.keys(LABELS) as Array<keyof LinearReport['entities']>)
    : []
  const problems = report
    ? entries.flatMap((entity) =>
        report.entities[entity].items
          .filter((item) => item.outcome !== 'created' && item.outcome !== 'updated')
          .map((item) => ({ entity, ...item }))
      )
    : []
  return (
    <>
      <ProjectsTableCard
        title="Reconciliation report"
        footer={
          report ? (
            <span className="flex gap-4">
              <a className="underline" href={`${base}?format=csv`} download>
                Download CSV
              </a>
              <a className="underline" href={base} download={`linear-import-${jobId}.json`}>
                Download JSON
              </a>
            </span>
          ) : (
            'Available after the import is committed'
          )
        }
      >
        <ProjectsTable
          caption="Reconciliation per entity type"
          columns={[
            { key: 'entity', header: 'Entity' },
            { key: 'source', header: 'Source' },
            { key: 'created', header: 'Created' },
            { key: 'updated', header: 'Updated' },
            { key: 'skipped', header: 'Skipped' },
            { key: 'failed', header: 'Failed' },
            { key: 'unsupported', header: 'Unsupported' },
            { key: 'conflicts', header: 'Conflicts' },
          ]}
        >
          {!report ? (
            <ProjectsTableEmpty colSpan={8} title="No report yet" />
          ) : (
            entries.map((entity) => {
              const row = report.entities[entity]
              return (
                <tr key={entity}>
                  <td className="text-fg text-small">{LABELS[entity]}</td>
                  {[row.source, row.created, row.updated, row.skipped, row.failed, row.unsupported, row.conflicts].map(
                    (value, index) => (
                      <td key={index} className="text-fg text-small text-right tabular-nums">
                        {value}
                      </td>
                    )
                  )}
                </tr>
              )
            })
          )}
        </ProjectsTable>
      </ProjectsTableCard>
      {report ? (
        <ProjectsTableCard
          title="Needs attention"
          footer={`${problems.length} records in this view`}
        >
          <ProjectsTable
            caption="Records that did not import cleanly"
            columns={[
              { key: 'entity', header: 'Entity' },
              { key: 'source', header: 'Source id' },
              { key: 'outcome', header: 'Outcome' },
              { key: 'reason', header: 'Reason' },
            ]}
          >
            {problems.length === 0 ? (
              <ProjectsTableEmpty colSpan={4} title="Nothing needs attention" />
            ) : (
              problems.map((item) => (
                <tr key={`${item.entity}:${item.sourceId}`}>
                  <td className="text-fg text-small">{LABELS[item.entity]}</td>
                  <td className="text-fg text-caption font-mono">{item.sourceId}</td>
                  <td className="text-fg text-small">{item.outcome}</td>
                  <td className="text-fg-muted text-small">{item.reason ?? ''}</td>
                </tr>
              ))
            )}
          </ProjectsTable>
        </ProjectsTableCard>
      ) : null}
    </>
  )
}
