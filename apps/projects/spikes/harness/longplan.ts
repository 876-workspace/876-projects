import {
  createSequentialId,
  type RichDoc,
  type RichDocRichText,
} from '@876/projects/richdoc'

function text(value: string): RichDocRichText {
  return [{ type: 'text', text: value }]
}

/**
 * Deterministic long plan for load/serialize budgets. Cycles the
 * spike-supported subset; IDs are sequential so diffs stay readable.
 */
export function createLongPlanDoc(blocks = 1000): RichDoc {
  const createId = createSequentialId('blk_long')
  const out: RichDoc['blocks'] = []
  for (let i = 0; i < blocks; i += 1) {
    const id = createId()
    switch (i % 8) {
      case 0:
        out.push({
          id,
          type: 'paragraph',
          data: { content: text(`Paragraph ${i} with some body text.`) },
        })
        break
      case 1:
        out.push({
          id,
          type: 'heading',
          data: { level: 2, content: text(`Section ${i}`) },
        })
        break
      case 2:
        out.push({
          id,
          type: 'bulleted-list',
          data: {
            items: [
              {
                id: createId(),
                content: text(`Bullet ${i}a`),
                children: [
                  {
                    id: createId(),
                    content: text(`Nested ${i}`),
                    children: [],
                  },
                ],
              },
              { id: createId(), content: text(`Bullet ${i}b`), children: [] },
            ],
          },
        })
        break
      case 3:
        out.push({
          id,
          type: 'checklist',
          data: {
            items: [
              {
                id: createId(),
                content: text(`Task ${i}`),
                checked: i % 2 === 0,
                children: [],
              },
            ],
          },
        })
        break
      case 4:
        out.push({
          id,
          type: 'quote',
          data: { content: text(`Quote ${i}`) },
        })
        break
      case 5:
        out.push({
          id,
          type: 'code',
          data: { language: 'ts', source: `const value${i} = ${i}` },
        })
        break
      case 6:
        out.push({
          id,
          type: 'table',
          data: {
            columns: [
              { header: text('Name') },
              { header: text('Value'), align: 'right' },
            ],
            rows: [
              { cells: [text(`row${i}`), text(String(i))] },
              { cells: [text(`row${i}b`), text(String(i + 1))] },
            ],
          },
        })
        break
      default:
        out.push({
          id,
          type: 'reference',
          data: {
            targetType: 'issue',
            targetId: `iss_${i}`,
            fallback: { title: `Issue ${i}` },
          },
        })
        break
    }
  }
  return { schema: '876.richdoc', version: 1, blocks: out }
}
