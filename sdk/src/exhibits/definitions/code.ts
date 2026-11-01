import { escapeHtml, escapeMarkdownInline } from '../../richdoc/escape.js'
import { defineExhibit } from '../contracts.js'
import { fileTreeSchema } from '../schemas.js'

export const fileTree = defineExhibit({
  id: 'code.file-tree',
  version: 1,
  carrier: 'exhibit',
  category: 'code',
  summary: 'Show a set of relative file paths.',
  whenToUse: 'Show which files make up the implementation surface.',
  whenNotToUse: 'Use code references for exact existing code.',
  schema: fileTreeSchema,
  examples: [
    { entries: [{ path: 'src/index.ts', kind: 'file', change: 'added' }] },
  ],
  upcast: (data) => data,
  toText: (d) =>
    [
      d.root,
      ...d.entries.map(
        (e) =>
          `${e.path} (${e.kind}${e.change ? `, ${e.change}` : ''})${e.note ? `: ${e.note}` : ''}`
      ),
    ]
      .filter(Boolean)
      .join('\n'),
  toMarkdown: (d) =>
    [
      d.root && escapeMarkdownInline(d.root),
      ...d.entries.map(
        (e) =>
          `- ${escapeMarkdownInline(e.path)} (${e.kind}${e.change ? `, ${e.change}` : ''})${e.note ? `: ${escapeMarkdownInline(e.note)}` : ''}`
      ),
    ]
      .filter(Boolean)
      .join('\n'),
  toStaticHtml: (d) =>
    `${d.root ? `<p>${escapeHtml(d.root)}</p>` : ''}<ul>${d.entries.map((e) => `<li>${escapeHtml(e.path)} (${escapeHtml(e.kind)}${e.change ? `, ${escapeHtml(e.change)}` : ''})${e.note ? `: ${escapeHtml(e.note)}` : ''}</li>`).join('')}</ul>`,
})
