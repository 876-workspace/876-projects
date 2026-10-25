import { Extension, Node } from '@tiptap/core'
import type { EditorState, Transaction } from '@tiptap/pm/state'

/**
 * Spike-only Tiptap nodes. Stock StarterKit/table/image cover the common
 * blocks; these prove the custom-block cost for 876-specific content.
 */

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    spikeMove: {
      moveSpikeBlockUp: () => ReturnType
      moveSpikeBlockDown: () => ReturnType
    }
  }
}

export const SpikeMention = Node.create({
  name: 'spikeMention',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: false,

  addAttributes() {
    return {
      userId: { default: '' },
      label: { default: '' },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'span[data-spike-mention]',
        getAttrs: (element) => {
          const el = element as HTMLElement
          return {
            userId: el.getAttribute('data-user-id') ?? '',
            label: el.getAttribute('data-label') ?? '',
          }
        },
      },
    ]
  },

  renderHTML({ node }) {
    return [
      'span',
      {
        'data-spike-mention': '',
        'data-user-id': node.attrs.userId as string,
        'data-label': node.attrs.label as string,
      },
      `@${node.attrs.label as string}`,
    ]
  },
})

const SPIKE_REFERENCE_TARGETS = ['phase', 'issue', 'software-entity', 'run']

export const SpikeReference = Node.create({
  name: 'spikeReference',
  group: 'block',
  atom: true,
  defining: true,

  addAttributes() {
    return {
      targetType: { default: 'issue' },
      targetId: { default: '' },
      title: { default: '' },
      summary: { default: '' },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'aside[data-spike-reference]',
        getAttrs: (element) => {
          const el = element as HTMLElement
          const targetType = el.getAttribute('data-target-type') ?? 'issue'
          return {
            targetType: SPIKE_REFERENCE_TARGETS.includes(targetType)
              ? targetType
              : 'issue',
            targetId: el.getAttribute('data-target-id') ?? '',
            title: el.getAttribute('data-title') ?? '',
            summary: el.getAttribute('data-summary') ?? '',
          }
        },
      },
    ]
  },

  renderHTML({ node }) {
    return [
      'aside',
      {
        'data-spike-reference': '',
        'data-target-type': node.attrs.targetType as string,
        'data-target-id': node.attrs.targetId as string,
        'data-title': node.attrs.title as string,
        'data-summary': node.attrs.summary as string,
      },
      (node.attrs.title as string) || 'Reference',
    ]
  },
})

const SPIKE_DEPENDENCY_KINDS = ['blocks', 'blocked-by', 'relates-to']

export const SpikeDependency = Node.create({
  name: 'spikeDependency',
  group: 'block',
  content: 'inline*',
  defining: true,

  addAttributes() {
    return {
      targetType: { default: 'issue' },
      targetId: { default: '' },
      kind: { default: 'blocked-by' },
      fallbackTitle: { default: '' },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'aside[data-spike-dependency]',
        getAttrs: (element) => {
          const el = element as HTMLElement
          const targetType = el.getAttribute('data-target-type') ?? 'issue'
          const kind = el.getAttribute('data-kind') ?? 'blocked-by'
          return {
            targetType: SPIKE_REFERENCE_TARGETS.includes(targetType)
              ? targetType
              : 'issue',
            targetId: el.getAttribute('data-target-id') ?? '',
            kind: SPIKE_DEPENDENCY_KINDS.includes(kind) ? kind : 'blocked-by',
            fallbackTitle: el.getAttribute('data-title') ?? '',
          }
        },
      },
    ]
  },

  renderHTML({ node }) {
    return [
      'aside',
      {
        'data-spike-dependency': '',
        'data-target-type': node.attrs.targetType as string,
        'data-target-id': node.attrs.targetId as string,
        'data-kind': node.attrs.kind as string,
        'data-title': node.attrs.fallbackTitle as string,
      },
      0,
    ]
  },
})

const SPIKE_CALLOUT_TONES = ['info', 'success', 'warning', 'danger', 'neutral']

export const SpikeCallout = Node.create({
  name: 'spikeCallout',
  group: 'block',
  content: 'inline*',
  defining: true,

  addAttributes() {
    return {
      tone: { default: 'info' },
      title: { default: '' },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'aside[data-spike-callout]',
        getAttrs: (element) => {
          const el = element as HTMLElement
          const tone = el.getAttribute('data-tone') ?? 'info'
          return {
            tone: SPIKE_CALLOUT_TONES.includes(tone) ? tone : 'info',
            title: el.getAttribute('data-title') ?? '',
          }
        },
      },
    ]
  },

  renderHTML({ node }) {
    return [
      'aside',
      {
        'data-spike-callout': '',
        class: `spike-callout spike-tone-${node.attrs.tone as string}`,
        'data-tone': node.attrs.tone as string,
        'data-title': node.attrs.title as string,
      },
      0,
    ]
  },
})

export const SpikeMermaid = Node.create({
  name: 'spikeMermaid',
  group: 'block',
  content: 'text*',
  code: true,
  defining: true,

  // Source rides as text content (editable in the spike). Title/description
  // have no spike mapping and drop in conversion, same as the Editor.js spike.
  addAttributes() {
    return {}
  },

  parseHTML() {
    return [{ tag: 'pre[data-spike-mermaid]' }]
  },

  renderHTML() {
    return [
      'pre',
      { 'data-spike-mermaid': '' },
      ['code', { 'data-language': 'mermaid' }, 0],
    ]
  },
})

/** Stable RichDoc IDs on every addressable block and list item. */
export const RichdocIds = Extension.create({
  name: 'richdocIds',

  addGlobalAttributes() {
    return [
      {
        types: [
          'paragraph',
          'heading',
          'bulletList',
          'orderedList',
          'listItem',
          'taskList',
          'taskItem',
          'blockquote',
          'codeBlock',
          'horizontalRule',
          'table',
          'tableRow',
          'tableHeader',
          'tableCell',
          'image',
          'spikeReference',
          'spikeDependency',
          'spikeCallout',
          'spikeMermaid',
        ],
        attributes: {
          richdocId: {
            default: null,
            parseHTML: (element) =>
              (element as HTMLElement).getAttribute('data-richdoc-id'),
            renderHTML: (attributes) =>
              attributes.richdocId
                ? { 'data-richdoc-id': attributes.richdocId as string }
                : {},
          },
        },
      },
    ]
  },
})

function dataAttr(attr: string, name: string) {
  return {
    default: null,
    parseHTML: (element: Element) =>
      (element as HTMLElement).getAttribute(name),
    renderHTML: (attributes: Record<string, unknown>) =>
      typeof attributes[attr] === 'string' &&
      (attributes[attr] as string).length > 0
        ? { [name]: attributes[attr] as string }
        : {},
  }
}

/**
 * Stock-node metadata the spike subset needs: quote attribution, code
 * filename, table/image captions, cell alignment. Carried as data-* attrs so
 * stock nodes need no per-node extension packages.
 */
export const SpikeBlockMeta = Extension.create({
  name: 'spikeBlockMeta',

  addGlobalAttributes() {
    return [
      {
        types: ['blockquote'],
        attributes: {
          attribution: dataAttr('attribution', 'data-attribution'),
        },
      },
      {
        types: ['codeBlock'],
        attributes: { filename: dataAttr('filename', 'data-filename') },
      },
      {
        types: ['table'],
        attributes: { caption: dataAttr('caption', 'data-caption') },
      },
      {
        types: ['tableHeader', 'tableCell'],
        attributes: { align: dataAttr('align', 'data-align') },
      },
      {
        types: ['image'],
        attributes: { caption: dataAttr('caption', 'data-caption') },
      },
    ]
  },
})

/** Alt+Arrow block move for keyboard reorder evidence. */
export const SpikeMove = Extension.create({
  name: 'spikeMove',

  addCommands() {
    const move =
      (direction: -1 | 1) =>
      ({
        state,
        dispatch,
      }: {
        state: EditorState
        dispatch?: (tr: Transaction) => void
      }) => {
        const { $from } = state.selection
        const index = $from.index(0)
        const target = index + direction
        if (target < 0 || target >= state.doc.childCount) return false
        const first = Math.min(index, target)
        const firstNode = state.doc.child(first)
        const secondNode = state.doc.child(first + 1)
        let pos = 0
        for (let i = 0; i < first; i += 1) {
          pos += state.doc.child(i).nodeSize
        }
        const end = pos + firstNode.nodeSize + secondNode.nodeSize
        const tr = state.tr.replaceWith(pos, end, [secondNode, firstNode])
        dispatch?.(tr)
        return true
      }
    return {
      moveSpikeBlockUp: () => move(-1),
      moveSpikeBlockDown: () => move(1),
    }
  },

  addKeyboardShortcuts() {
    return {
      'Alt-ArrowUp': () => this.editor.commands.moveSpikeBlockUp(),
      'Alt-ArrowDown': () => this.editor.commands.moveSpikeBlockDown(),
    }
  },
})

/** Minimal slash menu: `/` in an empty paragraph offers three inserts. */
export const SpikeSlash = Extension.create({
  name: 'spikeSlash',

  addKeyboardShortcuts() {
    return {
      '/': ({ editor }) => {
        const { $from } = editor.state.selection
        if (
          $from.parent.type.name !== 'paragraph' ||
          $from.parent.textContent !== ''
        ) {
          return false
        }
        openSpikeSlashMenu(editor.view.dom.getBoundingClientRect(), (kind) => {
          if (kind === 'heading') {
            editor
              .chain()
              .focus()
              .deleteRange({ from: $from.pos, to: $from.pos })
              .toggleHeading({ level: 2 })
              .run()
          } else if (kind === 'bullets') {
            editor.chain().focus().toggleBulletList().run()
          } else {
            editor.chain().focus().insertContent('slash kept literal').run()
          }
        })
        return true
      },
    }
  },
})

function openSpikeSlashMenu(
  _anchor: DOMRect,
  onPick: (kind: 'heading' | 'bullets' | 'text') => void
): void {
  closeSpikeSlashMenu()
  const menu = document.createElement('div')
  menu.className = 'spike-slash-menu'
  menu.setAttribute('role', 'menu')
  const options: ['heading' | 'bullets' | 'text', string][] = [
    ['heading', 'Heading'],
    ['bullets', 'Bulleted list'],
    ['text', 'Keep as text'],
  ]
  for (const [kind, label] of options) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = label
    button.dataset.spikeSlash = kind
    button.addEventListener('click', () => {
      closeSpikeSlashMenu()
      onPick(kind)
    })
    menu.append(button)
  }
  document.body.append(menu)
}

function closeSpikeSlashMenu(): void {
  document.querySelector('.spike-slash-menu')?.remove()
}
