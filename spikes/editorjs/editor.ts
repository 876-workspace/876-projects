import EditorJS, {
  type OutputData,
  type ToolConstructable,
} from '@editorjs/editorjs'
import Header from '@editorjs/header'
import List from '@editorjs/list'

import {
  SpikeCalloutTool,
  SpikeCodeTool,
  SpikeDependencyTool,
  SpikeDividerTool,
  SpikeImageTool,
  SpikeMermaidTool,
  SpikeMentionTool,
  SpikeQuoteTool,
  SpikeReferenceTool,
  SpikeTableTool,
} from './tools.js'

export interface SpikeEditorJsHandle {
  editor: EditorJS
  holder: HTMLElement
  destroy: () => Promise<void>
}

export async function mountSpikeEditorJs(
  data: OutputData,
  options: { readOnly?: boolean } = {}
): Promise<SpikeEditorJsHandle> {
  const holder = document.createElement('div')
  holder.className = 'spike-editorjs-holder'
  document.body.append(holder)
  const editor = new EditorJS({
    holder,
    data,
    readOnly: options.readOnly ?? false,
    minHeight: 0,
    tools: {
      header: {
        class: Header as unknown as ToolConstructable,
        config: { levels: [1, 2, 3] },
      },
      list: List as unknown as ToolConstructable,
      quote: SpikeQuoteTool as unknown as ToolConstructable,
      callout: SpikeCalloutTool as unknown as ToolConstructable,
      code: SpikeCodeTool as unknown as ToolConstructable,
      divider: SpikeDividerTool as unknown as ToolConstructable,
      table: SpikeTableTool as unknown as ToolConstructable,
      image: SpikeImageTool as unknown as ToolConstructable,
      reference: SpikeReferenceTool as unknown as ToolConstructable,
      dependency: SpikeDependencyTool as unknown as ToolConstructable,
      mermaid: SpikeMermaidTool as unknown as ToolConstructable,
      mention: SpikeMentionTool as unknown as ToolConstructable,
    },
  })
  await editor.isReady
  return {
    editor,
    holder,
    destroy: async () => {
      try {
        if (typeof editor.destroy === 'function') {
          await editor.destroy()
        }
      } catch {
        // Teardown races a failed mount; the holder still needs removal.
      }
      holder.remove()
    },
  }
}
