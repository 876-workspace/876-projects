import { escapeHtml, escapeMarkdownInline } from '../../richdoc/escape.js'
import { defineExhibit } from '../contracts.js'
import { flowDiagramSchema, statesDiagramSchema } from '../schemas.js'

export const flowDiagram = defineExhibit({
  id: 'diagram.flow',
  version: 1,
  carrier: 'exhibit',
  category: 'diagram',
  summary: 'Describe nodes and directed relationships.',
  whenToUse: 'Show which steps or components connect and in what direction.',
  whenNotToUse: 'Use prose for a simple statement.',
  schema: flowDiagramSchema,
  examples: [
    {
      nodes: [
        { id: 'a', label: 'Start' },
        { id: 'b', label: 'Finish' },
      ],
      edges: [{ from: 'a', to: 'b' }],
    },
  ],
  upcast: (data) => data,
  toText: (d) =>
    [
      ...d.nodes.map(
        (n) =>
          `${n.id}: ${n.label}${n.description ? ` — ${n.description}` : ''}`
      ),
      ...d.edges.map(
        (e) => `${e.from} → ${e.to}${e.label ? `: ${e.label}` : ''}`
      ),
    ].join('\n'),
  toMarkdown: (d) =>
    [
      ...d.nodes.map(
        (n) =>
          `- ${escapeMarkdownInline(n.id)}: ${escapeMarkdownInline(n.label)}`
      ),
      ...d.edges.map(
        (e) =>
          `- ${escapeMarkdownInline(e.from)} → ${escapeMarkdownInline(e.to)}${e.label ? `: ${escapeMarkdownInline(e.label)}` : ''}`
      ),
    ].join('\n'),
  toStaticHtml: (d) =>
    `<ul>${[...d.nodes.map((n) => `${n.id}: ${n.label}${n.description ? ` — ${n.description}` : ''}`), ...d.edges.map((e) => `${e.from} → ${e.to}${e.label ? `: ${e.label}` : ''}`)].map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul>`,
})

export const statesDiagram = defineExhibit({
  ...flowDiagram,
  id: 'diagram.states',
  summary: 'Show states and transitions.',
  whenToUse: 'Explain valid transitions between states.',
  schema: statesDiagramSchema,
  examples: [
    {
      states: [
        { id: 'open', label: 'Open' },
        { id: 'done', label: 'Done', terminal: true },
      ],
      transitions: [{ from: 'open', to: 'done', event: 'Complete' }],
      initial: 'open',
    },
  ],
  toText: (d) =>
    [
      ...d.states.map(
        (s) =>
          `${s.id}: ${s.label}${s.id === d.initial ? ' (initial)' : ''}${s.terminal ? ' (terminal)' : ''}${s.description ? ` — ${s.description}` : ''}`
      ),
      ...d.transitions.map(
        (t) =>
          `${t.from} → ${t.to}: ${t.event}${t.condition ? ` (${t.condition})` : ''}`
      ),
    ].join('\n'),
  toMarkdown: (d) =>
    [
      ...d.states.map(
        (s) =>
          `- ${escapeMarkdownInline(s.id)}: ${escapeMarkdownInline(s.label)}${s.id === d.initial ? ' (initial)' : ''}${s.terminal ? ' (terminal)' : ''}${s.description ? ` — ${escapeMarkdownInline(s.description)}` : ''}`
      ),
      ...d.transitions.map(
        (t) =>
          `- ${escapeMarkdownInline(t.from)} → ${escapeMarkdownInline(t.to)}: ${escapeMarkdownInline(t.event)}${t.condition ? ` (${escapeMarkdownInline(t.condition)})` : ''}`
      ),
    ].join('\n'),
  toStaticHtml: (d) =>
    `<ul>${[...d.states.map((s) => `${s.id}: ${s.label}${s.id === d.initial ? ' (initial)' : ''}${s.terminal ? ' (terminal)' : ''}${s.description ? ` — ${s.description}` : ''}`), ...d.transitions.map((t) => `${t.from} → ${t.to}: ${t.event}${t.condition ? ` (${t.condition})` : ''}`)].map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul>`,
})
