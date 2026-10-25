import { Editor, type JSONContent } from '@tiptap/core'
import Image from '@tiptap/extension-image'
import Link from '@tiptap/extension-link'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from '@tiptap/extension-table'
import StarterKit from '@tiptap/starter-kit'
import { isAllowedRichDocUrl } from '@876/projects/richdoc'

import {
  RichdocIds,
  SpikeBlockMeta,
  SpikeCallout,
  SpikeDependency,
  SpikeMermaid,
  SpikeMention,
  SpikeMove,
  SpikeReference,
  SpikeSlash,
} from './nodes.js'

export interface SpikeTiptapHandle {
  editor: Editor
  element: HTMLElement
  destroy: () => void
}

export function mountSpikeTiptap(
  content: JSONContent,
  options: { readOnly?: boolean } = {}
): SpikeTiptapHandle {
  const element = document.createElement('div')
  element.className = 'spike-tiptap-holder'
  document.body.append(element)
  const editor = new Editor({
    element,
    content,
    editable: !(options.readOnly ?? false),
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: false,
        trailingNode: false,
      }),
      Link.configure({
        openOnClick: false,
        isAllowedUri: (url) => isAllowedRichDocUrl(url, 'link'),
      }),
      Image,
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      TaskList,
      TaskItem.configure({ nested: true }),
      SpikeMention,
      SpikeReference,
      SpikeDependency,
      SpikeCallout,
      SpikeMermaid,
      RichdocIds,
      SpikeBlockMeta,
      SpikeMove,
      SpikeSlash,
    ],
  })
  return {
    editor,
    element,
    destroy: () => {
      editor.destroy()
      element.remove()
    },
  }
}
