import { Extension, Node } from '@tiptap/core'
import type { EditorState, Transaction } from '@tiptap/pm/state'

/**
 * Production RichDoc Tiptap nodes. Stock StarterKit/table/image/list cover
 * the writing blocks; these carry 876-specific content with stable RichDoc
 * IDs. Unknown native nodes fail visibly in conversion instead of dropping
 * content.
 */

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    richdocMove: {
      moveBlockUp: () => ReturnType
      moveBlockDown: () => ReturnType
    }
  }
  interface Storage {
    richdoc: {
      onEditReference?: (pos: number) => void
    }
  }
}

export const RichdocMention = Node.create({
  name: 'richdocMention',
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
        tag: 'span[data-richdoc-mention]',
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
        'data-richdoc-mention': '',
        'data-user-id': node.attrs.userId as string,
        'data-label': node.attrs.label as string,
      },
      `@${node.attrs.label as string}`,
    ]
  },
})

const REFERENCE_TARGETS = ['milestone', 'issue', 'software-entity', 'run']

export const RichdocReference = Node.create({
  name: 'richdocReference',
  group: 'block',
  atom: true,
  defining: true,
  draggable: true,

  addAttributes() {
    return {
      targetType: { default: 'issue' },
      targetId: { default: '' },
      title: { default: '' },
      summary: { default: null },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'aside[data-richdoc-reference]',
        getAttrs: (element) => {
          const el = element as HTMLElement
          const targetType = el.getAttribute('data-target-type') ?? 'issue'
          return {
            targetType: REFERENCE_TARGETS.includes(targetType)
              ? targetType
              : 'issue',
            targetId: el.getAttribute('data-target-id') ?? '',
            title: el.getAttribute('data-title') ?? '',
            summary: el.getAttribute('data-summary'),
          }
        },
      },
    ]
  },

  renderHTML({ node }) {
    return [
      'aside',
      {
        'data-richdoc-reference': '',
        'data-target-type': node.attrs.targetType as string,
        'data-target-id': node.attrs.targetId as string,
        'data-title': node.attrs.title as string,
        ...(typeof node.attrs.summary === 'string'
          ? { 'data-summary': node.attrs.summary }
          : {}),
      },
      (node.attrs.title as string) || 'Reference',
    ]
  },
})

const DEPENDENCY_KINDS = ['blocks', 'blocked-by', 'relates-to']

export const RichdocDependency = Node.create({
  name: 'richdocDependency',
  group: 'block',
  content: 'inline*',
  defining: true,

  addAttributes() {
    return {
      targetType: { default: 'issue' },
      targetId: { default: '' },
      kind: { default: 'relates-to' },
      fallbackTitle: { default: '' },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'aside[data-richdoc-dependency]',
        getAttrs: (element) => {
          const el = element as HTMLElement
          const targetType = el.getAttribute('data-target-type') ?? 'issue'
          const kind = el.getAttribute('data-kind') ?? 'relates-to'
          return {
            targetType: REFERENCE_TARGETS.includes(targetType)
              ? targetType
              : 'issue',
            targetId: el.getAttribute('data-target-id') ?? '',
            kind: DEPENDENCY_KINDS.includes(kind) ? kind : 'relates-to',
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
        'data-richdoc-dependency': '',
        'data-target-type': node.attrs.targetType as string,
        'data-target-id': node.attrs.targetId as string,
        'data-kind': node.attrs.kind as string,
        'data-title': node.attrs.fallbackTitle as string,
      },
      0,
    ]
  },
})

const CALLOUT_TONES = ['info', 'success', 'warning', 'danger', 'neutral']

export const RichdocCallout = Node.create({
  name: 'richdocCallout',
  group: 'block',
  content: 'inline*',
  defining: true,

  addAttributes() {
    return {
      tone: { default: 'info' },
      title: { default: null },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'aside[data-richdoc-callout]',
        getAttrs: (element) => {
          const el = element as HTMLElement
          const tone = el.getAttribute('data-tone') ?? 'info'
          return {
            tone: CALLOUT_TONES.includes(tone) ? tone : 'info',
            title: readJsonAttr(el, 'data-richdoc-title'),
          }
        },
      },
    ]
  },

  renderHTML({ node }) {
    return [
      'aside',
      {
        'data-richdoc-callout': '',
        'data-tone': node.attrs.tone as string,
        ...jsonAttr('data-richdoc-title', node.attrs.title as unknown[] | null),
      },
      0,
    ]
  },
})

export const RichdocMermaid = Node.create({
  name: 'richdocMermaid',
  group: 'block',
  content: 'text*',
  code: true,
  defining: true,

  // Source rides as text content. Title/description ride as attrs so the
  // spike's title/description drop does not recur; they render read-only.
  addAttributes() {
    return {
      title: { default: null },
      description: { default: null },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'pre[data-richdoc-mermaid]',
        getAttrs: (element) => {
          const el = element as HTMLElement
          return {
            title: readJsonAttr(el, 'data-richdoc-title'),
            description: readJsonAttr(el, 'data-richdoc-description'),
          }
        },
      },
    ]
  },

  renderHTML({ node }) {
    return [
      'pre',
      {
        'data-richdoc-mermaid': '',
        ...jsonAttr('data-richdoc-title', node.attrs.title as unknown[] | null),
        ...jsonAttr(
          'data-richdoc-description',
          node.attrs.description as unknown[] | null
        ),
      },
      ['code', { 'data-language': 'mermaid' }, 0],
    ]
  },
})

const ASSUMPTION_KINDS = ['assumption', 'unknown']
const ASSUMPTION_STATUSES = ['open', 'confirmed', 'invalidated']

export const RichdocAssumption = Node.create({
  name: 'richdocAssumption',
  group: 'block',
  content: 'inline*',
  defining: true,

  addAttributes() {
    return {
      kind: { default: 'assumption' },
      status: { default: 'open' },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'aside[data-richdoc-assumption]',
        getAttrs: (element) => {
          const el = element as HTMLElement
          const kind = el.getAttribute('data-kind') ?? 'assumption'
          const status = el.getAttribute('data-status') ?? 'open'
          return {
            kind: ASSUMPTION_KINDS.includes(kind) ? kind : 'assumption',
            status: ASSUMPTION_STATUSES.includes(status) ? status : 'open',
          }
        },
      },
    ]
  },

  renderHTML({ node }) {
    return [
      'aside',
      {
        'data-richdoc-assumption': '',
        'data-kind': node.attrs.kind as string,
        'data-status': node.attrs.status as string,
      },
      0,
    ]
  },
})

export const RichdocAttachment = Node.create({
  name: 'richdocAttachment',
  group: 'block',
  atom: true,
  defining: true,
  draggable: true,

  addAttributes() {
    return {
      url: { default: '' },
      filename: { default: '' },
      byteSize: { default: null },
      mimeType: { default: null },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'figure[data-richdoc-attachment]',
        getAttrs: (element) => {
          const el = element as HTMLElement
          const byteSize = el.getAttribute('data-byte-size')
          return {
            url: el.getAttribute('data-url') ?? '',
            filename: el.getAttribute('data-filename') ?? '',
            byteSize:
              byteSize !== null && /^\d+$/.test(byteSize)
                ? Number(byteSize)
                : null,
            mimeType: el.getAttribute('data-mime-type'),
          }
        },
      },
    ]
  },

  renderHTML({ node }) {
    return [
      'figure',
      {
        'data-richdoc-attachment': '',
        'data-url': node.attrs.url as string,
        'data-filename': node.attrs.filename as string,
        ...(typeof node.attrs.byteSize === 'number'
          ? { 'data-byte-size': String(node.attrs.byteSize) }
          : {}),
        ...(typeof node.attrs.mimeType === 'string'
          ? { 'data-mime-type': node.attrs.mimeType }
          : {}),
      },
      (node.attrs.filename as string) || 'Attachment',
    ]
  },
})

export const RichdocBookmark = Node.create({
  name: 'richdocBookmark',
  group: 'block',
  atom: true,
  defining: true,
  draggable: true,

  addAttributes() {
    return {
      url: { default: '' },
      title: { default: null },
      description: { default: null },
      siteName: { default: null },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'figure[data-richdoc-bookmark]',
        getAttrs: (element) => {
          const el = element as HTMLElement
          return {
            url: el.getAttribute('data-url') ?? '',
            title: el.getAttribute('data-title'),
            description: el.getAttribute('data-description'),
            siteName: el.getAttribute('data-site-name'),
          }
        },
      },
    ]
  },

  renderHTML({ node }) {
    return [
      'figure',
      {
        'data-richdoc-bookmark': '',
        'data-url': node.attrs.url as string,
        ...optionalAttr('data-title', node.attrs.title),
        ...optionalAttr('data-description', node.attrs.description),
        ...optionalAttr('data-site-name', node.attrs.siteName),
      },
      (node.attrs.title as string) || (node.attrs.url as string) || 'Bookmark',
    ]
  },
})

function sourceFallbackAttrs() {
  return {
    fallbackTitle: { default: '' },
    snippet: { default: null },
  }
}

function sourceFallbackParse(el: HTMLElement) {
  return {
    fallbackTitle: el.getAttribute('data-title') ?? '',
    snippet: el.getAttribute('data-snippet'),
  }
}

function sourceFallbackRender(node: {
  attrs: Record<string, unknown>
}): Record<string, string> {
  return {
    'data-title': String(node.attrs.fallbackTitle ?? ''),
    ...(typeof node.attrs.snippet === 'string'
      ? { 'data-snippet': node.attrs.snippet }
      : {}),
  }
}

export const RichdocCodeReference = Node.create({
  name: 'richdocCodeReference',
  group: 'block',
  atom: true,
  defining: true,
  draggable: true,

  addAttributes() {
    return {
      repository: { default: null },
      ref: { default: null },
      path: { default: '' },
      startLine: { default: null },
      endLine: { default: null },
      symbol: { default: null },
      ...sourceFallbackAttrs(),
    }
  },

  parseHTML() {
    return [
      {
        tag: 'figure[data-richdoc-code-reference]',
        getAttrs: (element) => {
          const el = element as HTMLElement
          return {
            repository: el.getAttribute('data-repository'),
            ref: el.getAttribute('data-ref'),
            path: el.getAttribute('data-path') ?? '',
            startLine: readLineAttr(el, 'data-start-line'),
            endLine: readLineAttr(el, 'data-end-line'),
            symbol: el.getAttribute('data-symbol'),
            ...sourceFallbackParse(el),
          }
        },
      },
    ]
  },

  renderHTML({ node }) {
    return [
      'figure',
      {
        'data-richdoc-code-reference': '',
        ...optionalAttr('data-repository', node.attrs.repository),
        ...optionalAttr('data-ref', node.attrs.ref),
        'data-path': node.attrs.path as string,
        ...optionalAttr(
          'data-start-line',
          lineAttr(node.attrs.startLine as number | null)
        ),
        ...optionalAttr(
          'data-end-line',
          lineAttr(node.attrs.endLine as number | null)
        ),
        ...optionalAttr('data-symbol', node.attrs.symbol),
        ...sourceFallbackRender(node),
      },
      (node.attrs.fallbackTitle as string) || 'Code reference',
    ]
  },
})

export const RichdocFileReference = Node.create({
  name: 'richdocFileReference',
  group: 'block',
  atom: true,
  defining: true,
  draggable: true,

  addAttributes() {
    return {
      path: { default: '' },
      symbol: { default: null },
      ...sourceFallbackAttrs(),
    }
  },

  parseHTML() {
    return [
      {
        tag: 'figure[data-richdoc-file-reference]',
        getAttrs: (element) => {
          const el = element as HTMLElement
          return {
            path: el.getAttribute('data-path') ?? '',
            symbol: el.getAttribute('data-symbol'),
            ...sourceFallbackParse(el),
          }
        },
      },
    ]
  },

  renderHTML({ node }) {
    return [
      'figure',
      {
        'data-richdoc-file-reference': '',
        'data-path': node.attrs.path as string,
        ...optionalAttr('data-symbol', node.attrs.symbol),
        ...sourceFallbackRender(node),
      },
      (node.attrs.fallbackTitle as string) || 'File reference',
    ]
  },
})

/**
 * Generic carrier for complex planning/visual blocks (decision, risk,
 * timeline, …). Data rides verbatim in attrs; clipboard HTML carries it as
 * JSON so copy/paste never degrades these blocks. Scalar fields edit in the
 * card form; richtext renders read-only so marks are never simplified.
 */
export const RichdocStructured = Node.create({
  name: 'richdocStructured',
  group: 'block',
  atom: true,
  defining: true,
  draggable: true,

  addAttributes() {
    return {
      blockType: { default: '' },
      data: { default: {} },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'section[data-richdoc-structured]',
        getAttrs: (element) => {
          const el = element as HTMLElement
          return {
            blockType: el.getAttribute('data-block-type') ?? '',
            data: readJsonAttr(el, 'data-richdoc-data') ?? {},
          }
        },
      },
    ]
  },

  renderHTML({ node }) {
    return [
      'section',
      {
        'data-richdoc-structured': '',
        'data-block-type': node.attrs.blockType as string,
        ...jsonAttr(
          'data-richdoc-data',
          (node.attrs.data as Record<string, unknown>) ?? {}
        ),
      },
      `Structured block (${(node.attrs.blockType as string) || 'unknown'})`,
    ]
  },
})

function optionalAttr(name: string, value: unknown): Record<string, string> {
  return typeof value === 'string' && value.length > 0 ? { [name]: value } : {}
}

function lineAttr(value: number | null): string | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1
    ? String(value)
    : null
}

function readLineAttr(el: HTMLElement, name: string): number | null {
  const raw = el.getAttribute(name)
  if (raw === null || !/^\d+$/.test(raw)) return null
  const value = Number(raw)
  return value >= 1 ? value : null
}

function jsonAttr(name: string, value: unknown): Record<string, string> {
  if (value === null || value === undefined) return {}
  try {
    return { [name]: JSON.stringify(value) }
  } catch {
    return {}
  }
}

function readJsonAttr(el: HTMLElement, name: string): unknown {
  const raw = el.getAttribute(name)
  if (raw === null) return null
  try {
    return JSON.parse(raw) as unknown
  } catch {
    return null
  }
}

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
          'image',
          'richdocReference',
          'richdocDependency',
          'richdocCallout',
          'richdocMermaid',
          'richdocAssumption',
          'richdocAttachment',
          'richdocBookmark',
          'richdocCodeReference',
          'richdocFileReference',
          'richdocStructured',
        ],
        attributes: {
          richdocAttrs: {
            default: null,
            parseHTML: (element) =>
              readJsonAttr(element as HTMLElement, 'data-richdoc-attrs'),
            renderHTML: (attributes) =>
              jsonAttr('data-richdoc-attrs', attributes.richdocAttrs),
          },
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
 * Stock-node metadata: quote attribution, code filename, table/image
 * captions (richtext), cell alignment, list start, image dimensions.
 * Carried as data-* attrs so stock nodes need no per-node extension
 * packages. Richtext rides as JSON so marks survive clipboard round-trips.
 */
export const RichdocBlockMeta = Extension.create({
  name: 'richdocBlockMeta',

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
        types: ['orderedList'],
        attributes: { start: numAttr('start', 'start') },
      },
      {
        types: ['table'],
        attributes: { caption: richtextAttr('caption') },
      },
      {
        types: ['tableHeader', 'tableCell'],
        attributes: { align: dataAttr('align', 'data-align') },
      },
      {
        types: ['image'],
        attributes: {
          caption: richtextAttr('caption'),
          width: numAttr('width', 'data-width'),
          height: numAttr('height', 'data-height'),
        },
      },
    ]
  },
})

function numAttr(attr: string, name: string) {
  return {
    default: null,
    parseHTML: (element: Element) => readLineAttr(element as HTMLElement, name),
    renderHTML: (attributes: Record<string, unknown>) =>
      typeof attributes[attr] === 'number'
        ? { [name]: String(attributes[attr]) }
        : {},
  }
}

function richtextAttr(attr: string) {
  return {
    default: null,
    parseHTML: (element: Element) =>
      readJsonAttr(element as HTMLElement, `data-richdoc-${attr}`),
    renderHTML: (attributes: Record<string, unknown>) =>
      jsonAttr(
        `data-richdoc-${attr}`,
        (attributes[attr] as unknown[] | null) ?? null
      ),
  }
}

/** Block move for keyboard reorder and block controls. */
export const RichdocMove = Extension.create({
  name: 'richdocMove',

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
      moveBlockUp: () => move(-1),
      moveBlockDown: () => move(1),
    }
  },

  addKeyboardShortcuts() {
    return {
      'Alt-ArrowUp': () => this.editor.commands.moveBlockUp(),
      'Alt-ArrowDown': () => this.editor.commands.moveBlockDown(),
    }
  },
})
