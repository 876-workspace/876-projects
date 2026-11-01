import { escapeHtml, escapeMarkdownInline } from '../../richdoc/escape.js'
import { defineExhibit } from '../contracts.js'
import { flowDiagramSchema } from '../schemas.js'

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
