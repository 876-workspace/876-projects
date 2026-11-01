import { useState } from 'react'
import { stepsSchema } from '@876/projects/exhibits'
import { FlowDiagram } from '../flow/flow-diagram.js'

export default function Steps({ data }: { data: unknown }) {
  const { steps } = stepsSchema.parse(data)
  const [index, setIndex] = useState(0)
  return (
    <div>
      <div className="exhibit-steps-screen">
        <p>
          Step {index + 1} of {steps.length}
        </p>
        <Step step={steps[index]} />
        <button
          type="button"
          disabled={index === 0}
          onClick={() => setIndex(index - 1)}
        >
          Previous
        </button>{' '}
        <button
          type="button"
          disabled={index === steps.length - 1}
          onClick={() => setIndex(index + 1)}
        >
          Next
        </button>
      </div>
      <div className="exhibit-steps-print">
        {steps.map((step, i) => (
          <Step key={i} step={step} />
        ))}
      </div>
    </div>
  )
}
function Step({
  step,
}: {
  step: ReturnType<typeof stepsSchema.parse>['steps'][number]
}) {
  return (
    <section>
      <h3>{step.title}</h3>
      <p>{step.body}</p>
      {step.diagram && (
        <FlowDiagram
          title={step.title}
          nodes={step.diagram.nodes.map((n) => ({
            key: n.id,
            label: n.label,
            description: n.description,
          }))}
          edges={step.diagram.edges}
        />
      )}
    </section>
  )
}
