import { dataSchemaSchema } from '@876/projects/exhibits'
import { FlowDiagram } from '../flow/flow-diagram.js'
export default function DataSchema({ data }: { data: unknown }) {
  const { models, relationships } = dataSchemaSchema.parse(data)
  return (
    <div>
      <FlowDiagram
        title="Model relationships"
        nodes={models.map((m) => ({ key: m.id, label: m.label }))}
        edges={relationships}
      />
      {models.map((model) => (
        <section key={model.id}>
          <h3>{model.label}</h3>
          <table>
            <thead>
              <tr>
                <th>Field</th>
                <th>Type</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              {model.fields.map((field, i) => (
                <tr key={i}>
                  <th scope="row">
                    {field.name}
                    {field.key && ' (key)'}
                  </th>
                  <td>{field.type}</td>
                  <td>{field.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      <ul>
        {relationships.map((r, i) => (
          <li key={i}>
            {models.find((m) => m.id === r.from)?.label} →{' '}
            {models.find((m) => m.id === r.to)?.label}
            {r.label && `: ${r.label}`}
          </li>
        ))}
      </ul>
    </div>
  )
}
