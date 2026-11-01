import { defineExhibit } from '../contracts.js'
import { barChartSchema, groupPieSegments, pieChartSchema } from '../schemas.js'
import { escapeHtml, escapeMarkdownInline } from '../../richdoc/escape.js'

function table(rows: string[][]): string {
  const [header, ...body] = rows
  return `<table><thead><tr>${header.map((cell) => `<th scope="col">${escapeHtml(cell)}</th>`).join('')}</tr></thead><tbody>${body.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
}
function markdown(rows: string[][]): string {
  const lines = rows.map(
    (row) =>
      `| ${row.map((cell) => escapeMarkdownInline(cell.replace(/\s*\n\s*/g, ' ')).replace(/\|/g, '\\|')).join(' | ')} |`
  )
  lines.splice(1, 0, `| ${rows[0].map(() => '---').join(' | ')} |`)
  return lines.join('\n')
}
const common = {
  version: 1,
  carrier: 'exhibit' as const,
  category: 'chart',
  whenNotToUse: 'Use prose or a table when a chart adds no insight.',
  upcast: (data: unknown) => data,
}
export const barChart = defineExhibit({
  ...common,
  id: 'chart.bar',
  summary: 'Compare magnitudes across categories.',
  whenToUse: 'Show which categories have larger or smaller values.',
  schema: barChartSchema,
  examples: [
    {
      categories: ['A', 'B'],
      series: [{ id: 's', name: 'Count', values: [1, 2] }],
    },
  ],
  toText: (d) =>
    d.categories
      .map(
        (c, i) =>
          `${c}: ${d.series.map((s) => `${s.name}: ${s.values[i]}`).join(', ')}`
      )
      .join('\n'),
  toMarkdown: (d) =>
    markdown([
      ['Category', ...d.series.map((s) => s.name)],
      ...d.categories.map((c, i) => [
        c,
        ...d.series.map((s) => String(s.values[i])),
      ]),
    ]),
  toStaticHtml: (d) =>
    table([
      ['Category', ...d.series.map((s) => s.name)],
      ...d.categories.map((c, i) => [
        c,
        ...d.series.map((s) => String(s.values[i])),
      ]),
    ]),
})
export const pieChart = defineExhibit({
  ...common,
  id: 'chart.pie',
  summary: 'Show shares of a whole.',
  whenToUse: 'Show how categories contribute to a whole.',
  schema: pieChartSchema,
  examples: [
    {
      segments: [
        { label: 'A', value: 1 },
        { label: 'B', value: 2 },
      ],
    },
  ],
  toText: (d) =>
    groupPieSegments(d.segments)
      .map((s) => `${s.label}: ${s.value}`)
      .join('\n'),
  toMarkdown: (d) =>
    markdown([
      ['Segment', 'Value'],
      ...groupPieSegments(d.segments).map((s) => [s.label, String(s.value)]),
    ]),
  toStaticHtml: (d) =>
    table([
      ['Segment', 'Value'],
      ...groupPieSegments(d.segments).map((s) => [s.label, String(s.value)]),
    ]),
})
