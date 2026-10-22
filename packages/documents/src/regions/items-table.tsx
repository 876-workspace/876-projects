import type {
  CurrencySymbolPosition,
  DocumentTemplateSettings,
  LayoutStructure,
  TableColumnKey,
} from '@876/core/document-templates'
import { totalsCurrencyPosition } from '@876/core/document-templates'

import { Fragment } from 'react'

import type {
  TemplatedDocumentCustomColumn,
  TemplatedDocumentData,
  TemplatedDocumentLine,
} from '../types'
import {
  addDisplayAmounts,
  formatCurrencyValue,
  renderItemCell,
  TextLines,
} from './shared'

export function DocumentItemsTable({
  structure,
  settings,
  document,
  accent,
}: {
  structure: LayoutStructure
  settings: DocumentTemplateSettings
  document: TemplatedDocumentData
  accent: string
}) {
  // Borders, columns and type ride on the resolved template settings; the
  // descriptor only chooses the `dense` column split and accent headings.
  if (document.statement) {
    return <StatementTable settings={settings} statement={document.statement} />
  }
  // Discount, tax and tax-percent columns appear only when some line carries
  // a value, so a document without discounts never shows an empty column.
  // The unit column hides while `quantityShowsUnit` prints it under quantity.
  const lineHas = {
    discount: document.lines.some((line) => Boolean(line.discount)),
    tax: document.lines.some((line) => Boolean(line.tax)),
    taxRate: document.lines.some((line) => Boolean(line.taxRate)),
  }
  const visibleColumns = settings.table.columns.filter(
    (column) =>
      column.show &&
      (column.key === 'discount'
        ? lineHas.discount
        : column.key === 'tax'
          ? lineHas.tax
          : column.key === 'tax-percent'
            ? lineHas.taxRate
            : column.key === 'unit' && settings.table.quantityShowsUnit
              ? false
              : true)
  )
  return (
    <TableBlock
      structure={structure}
      settings={settings}
      document={document}
      visibleColumns={visibleColumns}
      accent={accent}
    />
  )
}

function columnValue(
  column: TableColumnKey,
  line: TemplatedDocumentLine,
  index: number,
  currency: CurrencySymbolPosition,
  amountIncludesTax: boolean
): string {
  switch (column) {
    case 'line-number':
      return String(index + 1)
    case 'item':
      return line.name
    case 'quantity':
      return line.quantity
    case 'unit':
      return line.unit ?? '—'
    case 'rate':
      return formatCurrencyValue(line.rate, currency)
    case 'discount':
      // Discounts arrive as magnitudes; the renderer prefixes the minus sign.
      return line.discount
        ? `−${formatCurrencyValue(line.discount, currency)}`
        : '—'
    case 'tax':
      return line.tax ? formatCurrencyValue(line.tax, currency) : '—'
    case 'tax-percent':
      return line.taxRate ? line.taxRate : '—'
    case 'amount': {
      const amount =
        amountIncludesTax && line.tax
          ? addDisplayAmounts(line.amount, line.tax)
          : line.amount
      return formatCurrencyValue(amount, currency)
    }
  }
}

function visibleCustomColumns(
  settings: DocumentTemplateSettings,
  document: TemplatedDocumentData
): TemplatedDocumentCustomColumn[] {
  if (!settings.table.showCustomFieldColumns) return []
  return document.customColumns ?? []
}

function StatementTable({
  settings,
  statement,
}: {
  settings: DocumentTemplateSettings
  statement: NonNullable<TemplatedDocumentData['statement']>
}) {
  const columns = settings.table.statementColumns.filter(
    (column) => column.show
  )
  return (
    <div className="d876-doc__table-scroll">
      <table
        className={
          settings.table.showBorders
            ? 'd876-doc__table-bordered'
            : 'd876-doc__table'
        }
      >
        <thead>
          <tr
            style={{
              fontSize: `${settings.table.header.fontSize}pt`,
              color: settings.table.header.fontColor,
              backgroundColor:
                settings.table.header.backgroundColor ?? undefined,
            }}
          >
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className="d876-doc__header-cell"
                style={
                  column.widthPercent
                    ? { width: `${column.widthPercent}%` }
                    : undefined
                }
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody
          style={{
            fontSize: `${settings.table.row.fontSize}pt`,
            color: settings.table.row.fontColor,
            backgroundColor: settings.table.row.backgroundColor ?? undefined,
          }}
        >
          <tr>
            <td colSpan={columns.length}>
              {settings.labels.statementOpeningBalance}:{' '}
              {statement.openingBalance}
            </td>
          </tr>
          {statement.entries.map((entry, index) => (
            <tr key={index}>
              {columns.map((column) => (
                <td key={column.key} className="d876-doc__body-cell">
                  {entry[column.key]}
                </td>
              ))}
            </tr>
          ))}
          <tr>
            <td colSpan={columns.length}>
              {settings.labels.statementClosingBalance}:{' '}
              {statement.closingBalance}
            </td>
          </tr>
          {statement.aging?.map((bucket) => (
            <tr key={bucket.label}>
              <td colSpan={columns.length}>
                {bucket.label}: {bucket.amount}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function TableBlock({
  structure,
  settings,
  document,
  visibleColumns,
  accent,
}: {
  structure: LayoutStructure
  settings: DocumentTemplateSettings
  document: TemplatedDocumentData
  visibleColumns: DocumentTemplateSettings['table']['columns']
  accent: string
}) {
  const table = settings.table
  // `dense` splits the item cell so name and description read as columns.
  const dense =
    structure.table === 'dense' &&
    visibleColumns.some((column) => column.key === 'item')
  const headingStyle = structure.accentHeadings
    ? {
        fontSize: `${table.header.fontSize}pt`,
        color: accent,
        backgroundColor: undefined,
      }
    : {
        fontSize: `${table.header.fontSize}pt`,
        color: table.header.fontColor,
        backgroundColor: table.header.backgroundColor ?? undefined,
      }
  const customColumns = visibleCustomColumns(settings, document)
  // An invoice billed entirely from time reads as a timesheet: the item
  // column takes the template's task label. Mixed invoices keep the item
  // labels and mark each time line with its hours instead.
  const allTime =
    document.lines.length > 0 &&
    document.lines.every((line) => line.source === 'time')
  if (visibleColumns.length === 0 && customColumns.length === 0) return null
  // The custom border colour rides on the bordered variants only; the
  // borderless table keeps its rules-free rendering.
  const borderStyle = table.showBorders
    ? { borderColor: table.borderColor }
    : undefined
  return (
    <div className="d876-doc__table-scroll">
      <table
        style={borderStyle}
        className={
          table.showBorders ? 'd876-doc__table-bordered' : 'd876-doc__table'
        }
      >
        <thead>
          <tr style={headingStyle}>
            {visibleColumns.map((column) => (
              <HeaderCell
                key={column.key}
                label={
                  allTime && column.key === 'item'
                    ? table.timeLabels.item
                    : column.label
                }
                widthPercent={column.widthPercent}
                borderStyle={borderStyle}
                showBorders={table.showBorders}
                accentUnderline={structure.accentHeadings}
                accent={accent}
              />
            ))}
            {dense ? (
              <HeaderCell
                label={settings.table.timeLabels.description}
                widthPercent={null}
                borderStyle={borderStyle}
                showBorders={table.showBorders}
                accentUnderline={structure.accentHeadings}
                accent={accent}
              />
            ) : null}
            {customColumns.map((column) => (
              <HeaderCell
                key={column.key}
                label={column.label}
                widthPercent={table.customFieldColumnWidth}
                borderStyle={borderStyle}
                showBorders={table.showBorders}
                accentUnderline={structure.accentHeadings}
                accent={accent}
              />
            ))}
          </tr>
        </thead>
        <tbody
          style={{
            fontSize: `${table.row.fontSize}pt`,
            color: table.row.fontColor,
            backgroundColor: table.row.backgroundColor ?? undefined,
          }}
        >
          {document.lines.map((line, index) => {
            const isTimeLine = line.source === 'time'
            return (
              <tr
                key={line.id}
                style={borderStyle}
                className={
                  table.showBorders ? 'd876-doc__bordered-row' : undefined
                }
                data-source={isTimeLine ? 'time' : undefined}
              >
                {visibleColumns.map((column) => {
                  const currency = totalsCurrencyPosition(settings.totals)
                  if (column.key === 'item') {
                    const itemText = renderItemCell(line, table.itemFormat)
                    const showSeparateDescription =
                      !dense &&
                      table.showItemDescription &&
                      line.description &&
                      !table.itemFormat.includes('%item.description%')
                    return (
                      <Fragment key={column.key}>
                        <td
                          style={borderStyle}
                          className={
                            table.showBorders
                              ? 'd876-doc__body-cell-bordered'
                              : 'd876-doc__body-cell'
                          }
                        >
                          <TextLines text={itemText} />
                          {isTimeLine && line.hours ? (
                            <span
                              style={{
                                fontSize: `${table.description.fontSize}pt`,
                                color: table.description.fontColor,
                              }}
                              className="d876-doc__text-line"
                            >
                              {line.hours} {table.timeLabels.hours}
                            </span>
                          ) : null}
                          {showSeparateDescription ? (
                            <span
                              style={{
                                fontSize: `${table.description.fontSize}pt`,
                                color: table.description.fontColor,
                              }}
                              className="d876-doc__text-line"
                            >
                              <TextLines text={line.description ?? ''} />
                            </span>
                          ) : null}
                        </td>
                        {dense ? (
                          <td
                            style={borderStyle}
                            className={
                              table.showBorders
                                ? 'd876-doc__body-cell-bordered'
                                : 'd876-doc__body-cell'
                            }
                          >
                            <span
                              style={{
                                fontSize: `${table.description.fontSize}pt`,
                                color: table.description.fontColor,
                              }}
                            >
                              {line.description ? (
                                <TextLines text={line.description} />
                              ) : (
                                '—'
                              )}
                            </span>
                          </td>
                        ) : null}
                      </Fragment>
                    )
                  }
                  if (column.key === 'quantity') {
                    return (
                      <td
                        key={column.key}
                        style={borderStyle}
                        className={
                          table.showBorders
                            ? 'd876-doc__body-cell-bordered'
                            : 'd876-doc__body-cell'
                        }
                      >
                        {line.quantity}
                        {table.quantityShowsUnit && line.unit ? (
                          <span
                            style={{
                              fontSize: `${table.description.fontSize}pt`,
                              color: table.description.fontColor,
                            }}
                            className="d876-doc__text-line"
                          >
                            {line.unit}
                          </span>
                        ) : null}
                      </td>
                    )
                  }
                  return (
                    <td
                      key={column.key}
                      style={borderStyle}
                      className={
                        table.showBorders
                          ? 'd876-doc__body-cell-bordered'
                          : 'd876-doc__body-cell'
                      }
                    >
                      {columnValue(
                        column.key,
                        line,
                        index,
                        currency,
                        table.amountIncludesTax
                      )}
                    </td>
                  )
                })}
                {customColumns.map((column) => (
                  <td
                    key={column.key}
                    style={borderStyle}
                    className={
                      table.showBorders
                        ? 'd876-doc__body-cell-bordered'
                        : 'd876-doc__body-cell'
                    }
                  >
                    {line.customFields?.[column.key] ?? '—'}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function HeaderCell({
  label,
  widthPercent,
  borderStyle,
  showBorders,
  accentUnderline,
  accent,
}: {
  label: string
  widthPercent: number | null
  borderStyle: { borderColor: string } | undefined
  showBorders: boolean
  accentUnderline: boolean
  accent: string
}) {
  return (
    <th
      scope="col"
      style={{
        ...(widthPercent ? { width: `${widthPercent}%` } : null),
        ...borderStyle,
        ...(accentUnderline ? { borderBottom: `2px solid ${accent}` } : null),
      }}
      className={
        showBorders ? 'd876-doc__header-cell-bordered' : 'd876-doc__header-cell'
      }
    >
      {label}
    </th>
  )
}
