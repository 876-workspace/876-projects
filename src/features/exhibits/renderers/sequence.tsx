import { sequenceSchema } from '@876/projects/exhibits'
import { useId } from 'react'
export default function Sequence({ data }: { data: unknown }) {
  const arrow = useId()
  const { actors, messages } = sequenceSchema.parse(data)
  const width = Math.max(actors.length * 160, 320)
  const position = (id: string) =>
    actors.findIndex((a) => a.id === id) * 160 + 80
  return (
    <div>
      <svg
        role="img"
        aria-label="Message sequence"
        width={width}
        height={messages.length * 55 + 65}
        viewBox={`0 0 ${width} ${messages.length * 55 + 65}`}
      >
        <defs>
          <marker
            id={arrow}
            markerWidth="8"
            markerHeight="8"
            refX="7"
            refY="4"
            orient="auto"
          >
            <path d="M0 0 L8 4 L0 8 Z" fill="currentColor" />
          </marker>
        </defs>
        {actors.map((a) => (
          <g key={a.id}>
            <text
              x={position(a.id)}
              y="20"
              textAnchor="middle"
              fill="currentColor"
            >
              {a.label}
            </text>
            <line
              x1={position(a.id)}
              x2={position(a.id)}
              y1="30"
              y2={messages.length * 55 + 55}
              stroke="currentColor"
              strokeDasharray="4 4"
            />
          </g>
        ))}
        {messages.map((m, i) => (
          <g key={i}>
            <path
              d={
                m.from === m.to
                  ? `M ${position(m.from)} ${i * 55 + 55} h 40 v 15 h -40`
                  : `M ${position(m.from)} ${i * 55 + 55} H ${position(m.to)}`
              }
              fill="none"
              stroke="currentColor"
              markerEnd={`url(#${arrow})`}
            />
            <text
              x={(position(m.from) + position(m.to)) / 2}
              y={i * 55 + 49}
              textAnchor="middle"
              fill="currentColor"
            >
              {m.label}
            </text>
          </g>
        ))}
      </svg>
      <ol>
        {messages.map((m, i) => (
          <li key={i}>
            {actors.find((a) => a.id === m.from)?.label} →{' '}
            {actors.find((a) => a.id === m.to)?.label}: {m.label}
          </li>
        ))}
      </ol>
    </div>
  )
}
