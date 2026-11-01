import { groupPieSegments, pieChartSchema } from '@876/projects/exhibits'
import { useState } from 'react'
import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts'

export default function PieExhibit({ data }: { data: unknown }) {
  const chart = pieChartSchema.parse(data)
  const segments = groupPieSegments(chart.segments)
  const [show, setShow] = useState(false)
  return (
    <div>
      <p className="ex-sr-only">
        Pie chart showing{' '}
        {segments.map((s) => `${s.label}: ${s.value}`).join(', ')}.
      </p>
      <div className="exhibit-chart" aria-hidden="true" inert>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart accessibilityLayer={false}>
            <Pie
              data={segments}
              dataKey="value"
              nameKey="label"
              outerRadius="80%"
              paddingAngle={1}
              isAnimationActive={false}
            >
              {segments.map((_, i) => (
                <Cell key={i} fill={`var(--projects-exhibit-${i + 1})`} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="exhibit-legend">
        {segments.map((s, i) => (
          <li key={i}>
            <span
              aria-hidden="true"
              style={{ background: `var(--projects-exhibit-${i + 1})` }}
            />
            {s.label}: {s.value}
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="exhibit-toggle"
        aria-expanded={show}
        onClick={() => setShow(!show)}
      >
        View data
      </button>
      {show && (
        <table>
          <thead>
            <tr>
              <th scope="col">Segment</th>
              <th scope="col">Value</th>
            </tr>
          </thead>
          <tbody>
            {segments.map((s, i) => (
              <tr key={i}>
                <th scope="row">{s.label}</th>
                <td>{s.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
