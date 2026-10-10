import type { Editor } from '@tiptap/core'

/**
 * Host callbacks per editor instance, keyed weakly so editors garbage
 * collect cleanly. NodeViews read these instead of a mutated
 * `editor.storage` field, which the React Compiler rules forbid.
 */
const editReferenceHandlers = new WeakMap<Editor, (pos: number) => void>()

export function setEditReferenceHandler(
  editor: Editor,
  handler: (pos: number) => void
): void {
  editReferenceHandlers.set(editor, handler)
}

export function getEditReferenceHandler(
  editor: Editor
): ((pos: number) => void) | undefined {
  return editReferenceHandlers.get(editor)
}
