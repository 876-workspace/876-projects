import * as React from 'react'

export type SrTableProps = {
  caption: string
  columns: string[]
  rows: string[][]
}

/** The accessible alternative to a chart: every plotted value, in a table only screen readers see. */
export function SrTable({ caption, columns, rows }: SrTableProps) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <thead>
        <tr>
          {columns.map((column, index) => (
            <th key={`${index} ${column}`} scope="col">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={index}>
            {row.map((cell, cellIndex) => (
              <td key={cellIndex}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
