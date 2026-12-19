'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { MetricDirection, MetricResult } from '@876/projects/metrics'
import type { ReportDefinition, ReportResult } from '@876/projects/reports'

import { Callout } from '@/design-system/data/callout'
import { Empty, EmptyHeader, EmptyTitle } from '@/design-system/data/empty'
import { PageTitle } from '@/design-system/layout/page'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import {
  InsightGrid,
  InsightTile,
  InsightValue,
  metricInsight,
} from '@/design-system/insights'
import { formatDay } from '@/features/finance/format-money'
import {
  SavedReportActions,
  type ViewerSaved,
} from '../saved/saved-report-actions'
import type { FilterOptions } from './filters'
import { extraFigure, formatCell } from './format'
import { ReportChart } from './report-chart'
import { ReportTable } from './report-table'
import {
  ReportToolbar,
  ScopeControl,
  type ScopeOptions,
} from './report-toolbar'
import { RetryButton } from './retry-button'
import { viewerHref, type ViewerState } from './url-state'

export type HeadlineMetric = {
  result: MetricResult
  label: string
  direction: MetricDirection
}

export type ViewerBody =
  | { kind: 'unavailable'; reason: string }
  | { kind: 'needs-scope' }
  | { kind: 'invalid'; message: string }
  | { kind: 'error'; message: string; state: ViewerState }
  | {
      kind: 'ready'
      state: ViewerState
      result: ReportResult
      metrics: HeadlineMetric[]
      /** The same query over the previous period, when comparing. */
      previous: { result: ReportResult } | { error: string } | null
    }

const EMPTY_NOUNS: Record<string, string> = {
  issues: 'Issues',
  projects: 'Projects',
  finance: 'Projects',
  time: 'time entries',
  delivery: 'deployments',
  executions: 'agent sessions',
}

function emptyNoun(definition: ReportDefinition) {
  if (definition.key === 'goal-progress') return 'Goals'
  if (definition.key === 'workload') return 'people'
  return EMPTY_NOUNS[definition.category] ?? 'records'
}

function Headline({
  definition,
  result,
  metrics,
  previous,
}: {
  definition: ReportDefinition
  result: ReportResult
  metrics: HeadlineMetric[]
  previous: ReportResult | null
}) {
  const columnKeys = new Set(definition.columns.map((column) => column.key))
  const totals = result.totals[0]?.cells ?? {}
  const extras = Object.keys(totals).filter(
    (key) => !columnKeys.has(key) && !key.endsWith('-samples')
  )
  const compared = previous
    ? result.totals.flatMap((total) =>
        definition.columns
          .filter((column) => column.key in total.cells)
          .map((column) => ({
            column,
            currency: total.currency,
            value: total.cells[column.key],
            before: previous.totals.find((t) => t.currency === total.currency)
              ?.cells[column.key],
          }))
      )
    : []
  if (metrics.length + extras.length + compared.length === 0) return null

  return (
    <InsightGrid aria-label="Headline figures">
      {metrics.map(({ result: metric, label, direction }) => {
        const insight = metricInsight(metric, { label, direction })
        return (
          <InsightTile
            key={metric.key}
            title={label}
            size="compact"
            state={insight.state}
          >
            <InsightValue
              value={insight.value ?? '0'}
              context={insight.context}
              change={insight.change}
            />
          </InsightTile>
        )
      })}
      {extras.map((key) => {
        const figure = extraFigure(key, totals[key])
        const warning = result.warnings.find((w) => w.column === key)
        const samples = totals[`${key}-samples`]
        const before = previous?.totals[0]?.cells[key]
        const context = [
          typeof samples === 'number' ? `${samples} samples` : null,
          previous ? `Previous ${extraFigure(key, before).value}` : null,
        ]
          .filter(Boolean)
          .join(' · ')
        return (
          <InsightTile
            key={key}
            title={figure.label}
            size="compact"
            state={
              warning
                ? { kind: 'unavailable', reason: warning.message }
                : { kind: 'ready' }
            }
          >
            <InsightValue value={figure.value} context={context || undefined} />
          </InsightTile>
        )
      })}
      {compared.map(({ column, currency, value, before }) => (
        <InsightTile
          key={`${column.key}-${currency ?? ''}`}
          title={currency ? `${column.label} (${currency})` : column.label}
          size="compact"
          state={{ kind: 'ready' }}
        >
          <InsightValue
            value={formatCell(column, value, currency)}
            context={`Previous ${formatCell(column, before, currency)}`}
          />
        </InsightTile>
      ))}
    </InsightGrid>
  )
}

function Results({
  definition,
  body,
}: {
  definition: ReportDefinition
  body: Extract<ViewerBody, { kind: 'ready' }>
}) {
  const { state, result, metrics, previous } = body
  const period = result.context.period
  const previousResult =
    previous && 'result' in previous ? previous.result : null
  const { warnings } = result

  return (
    <>
      {period ? (
        <p className="text-fg-muted text-small">
          {formatDay(period.from)} – {formatDay(period.to - 1)} (
          {result.context.timezone})
          {previousResult?.context.period
            ? ` · compared with ${formatDay(previousResult.context.period.from)} – ${formatDay(previousResult.context.period.to - 1)}`
            : ''}
        </p>
      ) : null}
      {previous && 'error' in previous ? (
        <Callout label="The previous period could not be loaded">
          {previous.error}
        </Callout>
      ) : null}
      <Headline
        definition={definition}
        result={result}
        metrics={metrics}
        previous={previousResult}
      />
      {result.totalCount === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>
              No {emptyNoun(definition)} match these filters
            </EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          {definition.capabilities.chart && !state.hideChart ? (
            <ReportChart definition={definition} result={result} />
          ) : null}
          <ReportTable definition={definition} state={state} result={result} />
          {result.hasMore || state.cursor ? (
            <nav
              aria-label="Report pages"
              className="text-small flex flex-wrap items-center gap-4"
            >
              <span className="text-fg-muted">
                {result.rows.length} of {result.totalCount} rows on this page.
                Totals and the CSV cover every row.
              </span>
              {state.cursor ? (
                <Link
                  className="underline"
                  href={viewerHref(definition.key, { ...state, cursor: null })}
                >
                  First page
                </Link>
              ) : null}
              {result.nextCursor ? (
                <Link
                  className="underline"
                  href={viewerHref(definition.key, {
                    ...state,
                    cursor: result.nextCursor,
                  })}
                >
                  Next page
                </Link>
              ) : null}
            </nav>
          ) : null}
        </>
      )}
      {warnings.length > 0 ? (
        <ul className="text-fg-muted text-small" aria-label="Report notes">
          {warnings.map((warning) => (
            <li key={`${warning.code}-${warning.column ?? ''}`}>
              {warning.message}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  )
}

export function ReportViewer({
  definition,
  body,
  scopeOptions = {},
  filterOptions = {},
  saved,
}: {
  definition: ReportDefinition
  body: ViewerBody
  scopeOptions?: ScopeOptions
  filterOptions?: FilterOptions
  saved?: ViewerSaved
}) {
  const router = useRouter()
  const report = saved?.report ?? null

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>{report?.name ?? definition.name}</PageTitle>
          <p className="sr-only">{report?.description ?? definition.description}</p>
        </PageHeader.Title>
        <PageHeader.Controls>
          {
          saved && body.kind !== 'unavailable' ? (
            <SavedReportActions
              definition={definition}
              state={
                body.kind === 'ready' || body.kind === 'error'
                  ? body.state
                  : null
              }
              saved={saved}
            />
          ) : undefined
        }
        </PageHeader.Controls>
      </PageHeader.Root>
      {report ? (
        <p className="text-fg-muted text-small">
          Saved {definition.name} report
          {report.description ? ` · ${report.description}` : ''}
        </p>
      ) : null}
      {report && report.invalidParts.length > 0 ? (
        <Callout
          role="status"
          label="Some saved choices no longer apply and were left out"
        >
          {report.invalidParts.join(', ')}
        </Callout>
      ) : null}
      {saved?.problem ? (
        <Callout role="status" label="Saved reports">
          {saved.problem}
        </Callout>
      ) : null}
      <p className="text-fg-muted text-small">{definition.lifecycle}</p>

      {body.kind === 'unavailable' ? (
        <Callout role="status" label="This report is unavailable">
          {body.reason}
        </Callout>
      ) : null}

      {body.kind === 'invalid' ? (
        <Callout tone="negative" role="alert" label="This view cannot be shown">
          {body.message}{' '}
          <Link
            className="underline"
            href={report?.href ?? `/reports/${definition.key}`}
          >
            Reset the report
          </Link>
        </Callout>
      ) : null}

      {body.kind === 'needs-scope' ? (
        <>
          <p className="text-fg text-small">
            Choose what this report should cover.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <ScopeControl
              definition={definition}
              scope={null}
              options={scopeOptions}
              onChange={(scope) =>
                router.push(
                  viewerHref(definition.key, {
                    query: { key: definition.key, scope },
                    compare: false,
                    cursor: null,
                    saved: report?.id,
                  })
                )
              }
            />
          </div>
        </>
      ) : null}

      {body.kind === 'ready' || body.kind === 'error' ? (
        <ReportToolbar
          definition={definition}
          state={body.state}
          scopeOptions={scopeOptions}
          filterOptions={filterOptions}
        />
      ) : null}

      {body.kind === 'error' ? (
        <Callout
          tone="negative"
          role="alert"
          label="The report could not be loaded"
          action={<RetryButton />}
        >
          {body.message}
        </Callout>
      ) : null}

      {body.kind === 'ready' ? (
        <Results definition={definition} body={body} />
      ) : null}
    </div>
  )
}
