import { defineExhibit } from '../contracts.js'
import {
  barChartSchema,
  groupPieSegments,
  pieChartSchema,
  lineChartSchema,
  metricRowSchema,
} from '../schemas.js'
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

export const lineChart = defineExhibit({
  ...common,
  id: 'chart.line',
  summary: 'Show values across an axis.',
  whenToUse: 'Show how values change over time or across ordered points.',
  schema: lineChartSchema,
  examples: [
    {
      xAxis: { type: 'number' },
      yAxis: {},
      series: [
        {
          id: 's',
          name: 'Count',
          points: [
            { x: 1, y: 2 },
            { x: 2, y: 3 },
          ],
        },
      ],
    },
  ],
  toText: (d) =>
    d.series
      .flatMap((s) => s.points.map((p) => `${s.name}: ${p.x}, ${p.y}`))
      .join('\n'),
  toMarkdown: (d) =>
    markdown([
      ['Series', 'X', 'Y'],
      ...d.series.flatMap((s) =>
        s.points.map((p) => [s.name, String(p.x), String(p.y)])
      ),
    ]),
  toStaticHtml: (d) =>
    table([
      ['Series', 'X', 'Y'],
      ...d.series.flatMap((s) =>
        s.points.map((p) => [s.name, String(p.x), String(p.y)])
      ),
    ]),
})

export const metricRow = defineExhibit({
  ...common,
  id: 'metric.row',
  category: 'metric',
  summary: 'Show a small set of metrics.',
  whenToUse: 'Highlight related values and their changes.',
  schema: metricRowSchema,
  examples: [{ metrics: [{ label: 'Requests', value: 42, delta: 3 }] }],
  toText: (d) =>
    d.metrics
      .map(
        (m) =>
          `${m.label}: ${m.value}${m.unit ? ` ${m.unit}` : ''}${m.delta !== undefined ? ` (${m.delta >= 0 ? '+' : ''}${m.delta})` : ''}`
      )
      .join('\n'),
  toMarkdown: (d) =>
    markdown([
      ['Metric', 'Value', 'Delta'],
      ...d.metrics.map((m) => [
        m.label,
        `${m.value}${m.unit ? ` ${m.unit}` : ''}`,
        m.delta === undefined ? '' : `${m.delta >= 0 ? '+' : ''}${m.delta}`,
      ]),
    ]),
  toStaticHtml: (d) =>
    table([
      ['Metric', 'Value', 'Delta'],
      ...d.metrics.map((m) => [
        m.label,
        `${m.value}${m.unit ? ` ${m.unit}` : ''}`,
        m.delta === undefined ? '' : `${m.delta >= 0 ? '+' : ''}${m.delta}`,
      ]),
    ]),
})
