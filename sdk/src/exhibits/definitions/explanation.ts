import { escapeHtml, escapeMarkdownInline } from '../../richdoc/escape.js'
import { defineExhibit } from '../contracts.js'
import {
  scenariosSchema,
  stepsSchema,
  tradeoffsSchema,
  sequenceSchema,
  dataSchemaSchema,
} from '../schemas.js'
import type { z } from 'zod'

function definition<T>(
  id: string,
  summary: string,
  whenToUse: string,
  schema: z.ZodType<T>,
  example: T,
  lines: (data: T) => string[]
) {
  return defineExhibit({
    id,
    version: 1,
    carrier: 'exhibit',
    category: 'explanation',
    summary,
    whenToUse,
    whenNotToUse: 'Use prose for a simple statement.',
    schema,
    examples: [example],
    upcast: (data) => data,
    toText: (data) => lines(data).join('\n'),
    toMarkdown: (data) =>
      lines(data)
        .map((line) => `- ${escapeMarkdownInline(line)}`)
        .join('\n'),
    toStaticHtml: (data) =>
      `<ul>${lines(data)
        .map((line) => `<li>${escapeHtml(line)}</li>`)
        .join('')}</ul>`,
  })
}
export const scenarios = definition(
  'model.scenarios',
  'Authored scenarios',
  'Show how input choices change an outcome.',
  scenariosSchema,
  {
    inputs: [
      {
        id: 'size',
        label: 'Size',
        options: [
          { id: 'small', label: 'Small' },
          { id: 'large', label: 'Large' },
        ],
      },
    ],
    outcomes: [
      { when: { size: 'small' }, metrics: [{ label: 'Effort', value: 'Low' }] },
      {
        when: { size: 'large' },
        metrics: [{ label: 'Effort', value: 'High' }],
      },
    ],
  },
  (d) =>
    d.outcomes.map(
      (o) =>
        `${d.inputs.map((i) => `${i.label}: ${i.options.find((p) => p.id === o.when[i.id])?.label}`).join(', ')} — ${o.metrics.map((m) => `${m.label}: ${m.value}${m.unit ? ` ${m.unit}` : ''}`).join(', ')}${o.note ? ` — ${o.note}` : ''}`
    )
)
export const steps = definition(
  'explainer.steps',
  'Explanation steps',
  'Show how a mechanism unfolds across stages.',
  stepsSchema,
  {
    steps: [
      { title: 'Prepare', body: 'Gather inputs.' },
      { title: 'Apply', body: 'Apply the change.' },
    ],
  },
  (d) =>
    d.steps.flatMap((s, i) => [
      `${i + 1}. ${s.title}: ${s.body}`,
      ...(s.diagram
        ? [
            ...s.diagram.nodes.map(
              (n) =>
                `${n.id}: ${n.label}${n.description ? ` — ${n.description}` : ''}`
            ),
            ...s.diagram.edges.map(
              (e) => `${e.from} → ${e.to}${e.label ? `: ${e.label}` : ''}`
            ),
          ]
        : []),
    ])
)
export const tradeoffs = definition(
  'decision.tradeoffs',
  'Decision tradeoffs',
  'Show how options compare across criteria.',
  tradeoffsSchema,
  {
    criteria: [{ id: 'cost', label: 'Cost' }],
    options: [
      { label: 'Build', ratings: [{ criterion: 'cost', rating: 'weak' }] },
      { label: 'Reuse', ratings: [{ criterion: 'cost', rating: 'strong' }] },
    ],
  },
  (d) =>
    d.options.flatMap((o) =>
      o.ratings.map(
        (r) =>
          `${o.label} — ${d.criteria.find((c) => c.id === r.criterion)?.label}: ${r.rating}${r.note ? ` — ${r.note}` : ''}`
      )
    )
)
export const sequence = definition(
  'diagram.sequence',
  'Message sequence',
  'Show the order of messages between actors.',
  sequenceSchema,
  {
    actors: [
      { id: 'client', label: 'Client' },
      { id: 'server', label: 'Server' },
    ],
    messages: [{ from: 'client', to: 'server', label: 'Request' }],
  },
  (d) =>
    d.messages.map(
      (m, i) =>
        `${i + 1}. ${d.actors.find((a) => a.id === m.from)?.label} → ${d.actors.find((a) => a.id === m.to)?.label}: ${m.label}`
    )
)
export const dataSchema = definition(
  'data.schema',
  'Data schema',
  'Show models, fields and their relationships.',
  dataSchemaSchema,
  {
    models: [
      {
        id: 'user',
        label: 'User',
        fields: [{ name: 'id', type: 'string', key: true }],
      },
      {
        id: 'issue',
        label: 'Issue',
        fields: [{ name: 'owner', type: 'string' }],
      },
    ],
    relationships: [{ from: 'user', to: 'issue', label: 'owns' }],
  },
  (d) => [
    ...d.models.flatMap((m) => [
      m.label,
      ...m.fields.map(
        (f) =>
          `${f.name}: ${f.type}${f.key ? ' (key)' : ''}${f.note ? ` — ${f.note}` : ''}`
      ),
    ]),
    ...d.relationships.map(
      (r) => `${r.from} → ${r.to}${r.label ? `: ${r.label}` : ''}`
    ),
  ]
)
