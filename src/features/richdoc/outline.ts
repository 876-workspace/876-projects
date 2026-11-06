import type { RichDoc, RichDocRichText } from '@876/projects/richdoc'

export interface RichDocOutlineItem {
  /** Element id of the heading in the static reader (`rd-<blockId>`). */
  id: string
  level: 1 | 2 | 3
  title: string
}

function plain(nodes: RichDocRichText): string {
  return nodes
    .map((node) => (node.type === 'mention' ? node.label : node.text))
    .join('')
    .trim()
}

/** Headings of a document, for section navigation. Empty headings are skipped. */
export function richDocOutline(
  doc: RichDoc,
  maxLevel: 1 | 2 | 3 = 2
): RichDocOutlineItem[] {
  return doc.blocks.flatMap((block) => {
    if (block.type !== 'heading' || block.data.level > maxLevel) return []
    const title = plain(block.data.content)
    return title
      ? [{ id: `rd-${block.id}`, level: block.data.level, title }]
      : []
  })
}
