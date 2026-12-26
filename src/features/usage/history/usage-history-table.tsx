import Link from 'next/link'

import { ModelName } from '@/ai/catalog/model-name'
import { ListRow, ListRowGroup } from '@/design-system/data/list-row'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'

import { API_PRICE_LABEL, formatCompactNumber } from '../usage-amounts'
import { MissingFigure } from '../usage-figures'
import { percentText, type HistoryRow } from './usage-history-model'
import type { HistoryMeasure } from './usage-history-query'

const known = (text: string | null) => text ?? <MissingFigure />
const tokensText = ({ tokens }: HistoryRow) =>
  tokens === null ? null : formatCompactNumber(tokens)
const cachedText = ({ cachedShare }: HistoryRow) =>
  cachedShare === null ? null : percentText(cachedShare)
const sessionsText = ({ sessions }: HistoryRow) =>
  sessions.toLocaleString('en-US')

function RowName({ row }: { row: HistoryRow }) {
  return row.model ? (
    <ModelName
      modelKey={row.model}
      rawModelIdentifier={row.model}
      name={row.model}
      showEffort={false}
      size={14}
    />
  ) : (
    row.label
  )
}

/** Every group of the range. A row opens the report about it where there is one. */
export function UsageHistoryTable({
  rows,
  breakdownLabel,
  measure,
  showPaid,
  canOpenReports,
}: {
  rows: readonly HistoryRow[]
  breakdownLabel: string
  measure: HistoryMeasure
  showPaid: boolean
  canOpenReports: boolean
}) {
  const hrefOf = (row: HistoryRow) => (canOpenReports ? row.href : undefined)
  const sorted = (column: HistoryMeasure) =>
    column === measure ? ('descending' as const) : undefined
  return (
    <>
      <div className="max-md:hidden">
        <Table density="compact" aria-label={`Usage by ${breakdownLabel}`}>
          <TableHeader>
            <TableRow>
              <TableHead>{breakdownLabel}</TableHead>
              <TableHead className="text-right" aria-sort={sorted('tokens')}>
                Tokens
              </TableHead>
              <TableHead className="text-right">Cached share</TableHead>
              <TableHead className="text-right" aria-sort={sorted('api-value')}>
                {API_PRICE_LABEL}
              </TableHead>
              {showPaid ? (
                <TableHead className="text-right" aria-sort={sorted('paid')}>
                  Paid
                </TableHead>
              ) : null}
              <TableHead className="text-right">Sessions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              const href = hrefOf(row)
              return (
                <TableRow key={row.key}>
                  <TableCell>
                    <span className="flex min-w-0 items-center gap-2">
                      {href && !row.model ? (
                        <Link href={href} className="truncate hover:underline">
                          {row.label}
                        </Link>
                      ) : (
                        <RowName row={row} />
                      )}
                      {/* The name of a model leads to its catalog page. */}
                      {href && row.model ? (
                        <Link
                          href={href}
                          aria-label={`Report about ${row.label}`}
                          className="text-fg-muted text-small hover:text-fg hover:underline"
                        >
                          Report
                        </Link>
                      ) : null}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {known(tokensText(row))}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {known(cachedText(row))}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {known(row.apiValue)}
                  </TableCell>
                  {showPaid ? (
                    <TableCell className="text-right tabular-nums">
                      {known(row.paid)}
                    </TableCell>
                  ) : null}
                  <TableCell className="text-right tabular-nums">
                    {sessionsText(row)}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
      <ListRowGroup
        className="md:hidden"
        aria-label={`Usage by ${breakdownLabel}`}
      >
        {rows.map((row) => {
          const href = hrefOf(row)
          const texts = {
            tokens: tokensText(row) && `${tokensText(row)} tokens`,
            'api-value': row.apiValue,
            paid: showPaid && row.paid ? `${row.paid} paid` : null,
          }
          const { [measure]: main, ...others } = texts
          return (
            <ListRow
              key={row.key}
              {...(href ? { href } : {})}
              title={row.label}
              subtitle={[
                ...Object.values(others),
                cachedText(row) && `${cachedText(row)} cached`,
                `${sessionsText(row)} ${row.sessions === 1 ? 'session' : 'sessions'}`,
              ]
                .filter(Boolean)
                .join(' · ')}
              trailing={
                <span className="text-small text-fg tabular-nums">
                  {known(main)}
                </span>
              }
            />
          )
        })}
      </ListRowGroup>
    </>
  )
}
