'use client'

import type { ExecutionReportListRow } from '@876/projects/contracts'

import { formatDate } from '@/features/projects/format-date'
import type { StatusTone } from '@/features/projects/status-tones'
import type { ServedRows } from '@/lib/views/view-list-request'

import { AgentCell, agentLabel } from './agent-cell'
import {
  choiceLabel,
  DateCell,
  IssueCell,
  NONE,
  RecordName,
  RelatedCell,
  StatusCell,
} from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'

type Report = ExecutionReportListRow

const reportHref = ({ id }: Report) => `/reports/runs/${encodeURIComponent(id)}`

const label = (field: string, value: string) =>
  choiceLabel('projects.execution-reports', field, value)

const STATUS_TONES: Record<Report['status'], StatusTone> = {
  final: 'positive',
  partial: 'warning',
  superseded: 'neutral',
}
const RESULT_TONES: Partial<Record<NonNullable<Report['result']>, StatusTone>> =
  { partial: 'warning', failed: 'negative' }

const agentOf = (report: Report) => ({
  harness: report.harnessKey,
  model: report.rawModelIdentifier ?? report.modelKey,
  role: report.role,
})

const definition: ListDefinition<Report> = {
  copy: {
    section: 'Execution reports',
    noun: 'reports',
    empty: {
      title: 'No reports yet',
      description: 'Agents hand in a report at the end of a run.',
    },
    noResults: { title: 'No reports match' },
    error: { title: 'Reports could not be loaded' },
  },
  searchPlaceholder: 'Search reports by title or summary…',
  href: reportHref,
  columns: () => ({
    report: {
      cell: (report) => (
        <RecordName
          name={report.title}
          href={reportHref(report)}
          detail={report.summary}
        />
      ),
    },
    issue: {
      cell: ({ issueIdentifier }) => (
        <IssueCell issue={{ identifier: issueIdentifier }} />
      ),
    },
    project: {
      cell: ({ projectId, projectKey }) => (
        <RelatedCell
          id={projectId}
          name={projectKey}
          href={`/projects/${encodeURIComponent(projectId)}`}
          hidden="Private project"
        />
      ),
    },
    status: {
      cell: ({ status }) => (
        <StatusCell
          label={label('status', status)}
          tone={STATUS_TONES[status]}
        />
      ),
    },
    result: {
      cell: ({ result }) => {
        if (!result) return NONE
        const tone = RESULT_TONES[result]
        return tone ? (
          <StatusCell label={label('result', result)} tone={tone} />
        ) : (
          <span className="text-fg-muted">{label('result', result)}</span>
        )
      },
    },
    kind: {
      cell: ({ kind }) => label('kind', kind),
      cellClassName: 'text-fg-muted',
    },
    agent: { cell: (report) => <AgentCell agent={agentOf(report)} /> },
    role: {
      cell: ({ role }) => (role ? label('role', role) : NONE),
      cellClassName: 'text-fg-muted',
    },
    submitted: {
      cell: ({ submittedAt }) => <DateCell value={submittedAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
  }),
  phoneRow: () => ({
    label: ({ title }) => `Open ${title}`,
    primary: ({ title }) => title,
    secondary: (report) => [
      report.status === 'final' ? null : label('status', report.status),
      report.result ? label('result', report.result) : null,
      report.issueIdentifier,
      agentLabel(agentOf(report)),
    ],
    meta: ({ submittedAt }) => formatDate(submittedAt),
  }),
  groupValue: (report, field) => {
    switch (field) {
      case 'status':
        return report.status
      case 'result':
        return report.result ?? null
      case 'kind':
        return report.kind
      case 'role':
        return report.role
      default:
        return null
    }
  },
}

export function ReportsList({
  served,
}: {
  served: ServedRows<ListPage<Report>>
}) {
  return <ListSection definition={definition} served={served} />
}
