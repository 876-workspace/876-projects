import { escapeHtml, escapeMarkdownInline } from '../../richdoc/escape.js'
import { defineExhibit } from '../contracts.js'
import { fileTreeSchema, codeDiffSchema } from '../schemas.js'
import { diffMarkdownLines } from '../../richdoc/textdiff.js'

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

export const codeDiff = defineExhibit({
  ...fileTree,
  id: 'code.diff',
  summary: 'Show a code change.',
  whenToUse: 'Compare proposed code before and after a change.',
  schema: codeDiffSchema,
  examples: [
    { file: 'src/index.ts', before: 'const x = 1', after: 'const x = 2' },
  ],
  toText: (d) =>
    [
      d.file,
      ...diffMarkdownLines(d.before, d.after).ops.map(
        (o) =>
          `${o.op === 'added' ? '+' : o.op === 'removed' ? '-' : ' '} ${o.text}`
      ),
    ].join('\n'),
  toMarkdown: (d) =>
    `${escapeMarkdownInline(d.file)}\n\n${diffMarkdownLines(d.before, d.after)
      .ops.map(
        (o) =>
          `- ${escapeMarkdownInline(`${o.op === 'added' ? '+' : o.op === 'removed' ? '-' : ' '} ${o.text}`)}`
      )
      .join('\n')}`,
  toStaticHtml: (d) =>
    `<p>${escapeHtml(d.file)}</p><pre>${diffMarkdownLines(d.before, d.after)
      .ops.map((o) =>
        escapeHtml(
          `${o.op === 'added' ? '+' : o.op === 'removed' ? '-' : ' '} ${o.text}`
        )
      )
      .join('\n')}</pre>`,
})
