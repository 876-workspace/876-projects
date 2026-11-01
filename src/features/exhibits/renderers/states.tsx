import { statesDiagramSchema } from '@876/projects/exhibits'
import { FlowDiagram } from '../flow/flow-diagram.js'

export default function StatesExhibit({ data }: { data: unknown }) {
  const diagram = statesDiagramSchema.parse(data)
  return (
    <>
      <FlowDiagram
        title="State diagram"
        nodes={diagram.states.map((s) => ({
          key: s.id,
          label: s.label,
          description: s.description,
        }))}
        edges={diagram.transitions.map((t) => ({
          from: t.from,
          to: t.to,
          label: `${t.event}${t.condition ? ` (${t.condition})` : ''}`,
        }))}
        selectable
        initial={diagram.initial}
      />
      <ul>
        {diagram.states.map((s) => (
          <li key={s.id}>
            {s.label}
            {s.id === diagram.initial ? ' (initial)' : ''}
            {s.terminal ? ' (terminal)' : ''}
            {s.description ? `: ${s.description}` : ''}
          </li>
        ))}
        {diagram.transitions.map((t, i) => (
          <li key={i}>
            {diagram.states.find((s) => s.id === t.from)?.label} →{' '}
            {diagram.states.find((s) => s.id === t.to)?.label}: {t.event}
            {t.condition ? ` (${t.condition})` : ''}
          </li>
        ))}
      </ul>
    </>
  )
}
