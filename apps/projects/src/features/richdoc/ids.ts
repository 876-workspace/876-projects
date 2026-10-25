import type { JSONContent } from '@tiptap/core'
import { createRichDocBlockId } from '@876/projects/richdoc'

/**
 * Regenerate every `richdocId` attr in a Tiptap JSON tree. Used when
 * duplicating or pasting blocks so copies never share stable IDs with the
 * source; ordinary edits and reorders keep IDs untouched.
 */
export function regenerateTiptapIds(
  node: JSONContent,
  createId: () => string = createRichDocBlockId
): JSONContent {
  const attrs =
    node.attrs && typeof node.attrs === 'object' ? { ...node.attrs } : undefined
  if (
    attrs &&
    typeof attrs.richdocId === 'string' &&
    attrs.richdocId.length > 0
  ) {
    attrs.richdocId = createId()
  }
  return {
    ...node,
    ...(attrs ? { attrs } : {}),
    ...(node.content
      ? {
          content: node.content.map((child) =>
            regenerateTiptapIds(child, createId)
          ),
        }
      : {}),
    ...(node.marks ? { marks: node.marks } : {}),
    ...(node.text !== undefined ? { text: node.text } : {}),
  }
}

/** Collect every `richdocId` in a Tiptap JSON tree (test/verification aid). */
export function collectTiptapIds(node: JSONContent): string[] {
  const out: string[] = []
  const visit = (entry: JSONContent): void => {
    const id = entry.attrs?.richdocId
    if (typeof id === 'string' && id.length > 0) out.push(id)
    for (const child of entry.content ?? []) visit(child)
  }
  visit(node)
  return out
}
