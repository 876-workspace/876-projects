import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { createRichDocBlockId } from '@876/projects/richdoc'

/**
 * Assigns stable RichDoc IDs to ID-bearing blocks the moment they enter the
 * document, and rewrites duplicates introduced by paste or duplicate so
 * copies never share identity with their source. Without this, conversion
 * would mint fresh IDs on every serialize, churning block identity across
 * keystrokes and defeating revision diffs. Terminates: the follow-up
 * transaction finds IDs present and unique.
 */
export const RichdocEnsureIds = Extension.create({
  name: 'richdocEnsureIds',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('richdocEnsureIds'),
        appendTransaction(transactions, _oldState, newState) {
          if (!transactions.some((tr) => tr.docChanged)) return null
          const tr = newState.tr
          const seen = new Set<string>()
          let changed = false
          newState.doc.descendants((node, pos) => {
            if (!node.isBlock) return true
            const attrs = node.type.spec.attrs as
              Record<string, unknown> | undefined
            if (!attrs || !('richdocId' in attrs)) return true
            const current = node.attrs.richdocId as unknown
            if (
              typeof current === 'string' &&
              current !== '' &&
              !seen.has(current)
            ) {
              seen.add(current)
              return true
            }
            const fresh = createRichDocBlockId()
            seen.add(fresh)
            tr.setNodeAttribute(pos, 'richdocId', fresh)
            changed = true
            return true
          })
          return changed ? tr : null
        },
      }),
    ]
  },
})
