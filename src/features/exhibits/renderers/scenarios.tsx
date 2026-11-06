import { useState } from 'react'
import { scenariosSchema } from '@876/projects/exhibits'

export default function Scenarios({ data }: { data: unknown }) {
  const scenario = scenariosSchema.parse(data)
  const [selected, setSelected] = useState(() =>
    Object.fromEntries(
      scenario.inputs.map((input) => [input.id, input.options[0].id])
    )
  )
  const outcome = scenario.outcomes.find((item) =>
    scenario.inputs.every((input) => item.when[input.id] === selected[input.id])
  )
  return (
    <div>
      {scenario.inputs.map((input) => (
        <label key={input.id}>
          {input.label}{' '}
          <select
            value={selected[input.id]}
            onChange={(event) =>
              setSelected({ ...selected, [input.id]: event.target.value })
            }
          >
            {input.options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      ))}
      <div aria-live="polite">
        {outcome?.metrics.map((metric) => (
          <p key={metric.label}>
            {metric.label}: {metric.value} {metric.unit}
          </p>
        ))}
        {outcome?.note && <p>{outcome.note}</p>}
      </div>
    </div>
  )
}
