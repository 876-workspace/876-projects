import { Mark, markPasteRule } from '@tiptap/core'
import { isAllowedRichDocUrl } from '@876/projects/richdoc'

/**
 * Minimal link mark without linkifyjs. The stock `@tiptap/extension-link`
 * pulls linkifyjs (~100 KiB) for autolink/paste detection; Plans links are
 * set explicitly or pasted as bare URLs, so a small mark with the shared
 * RichDoc URL policy is enough.
 */

const BARE_URL_PATTERN =
  /https?:\/\/[^\s<>"']+|mailto:[^\s<>"']+|tel:[^\s<>"']+/gi

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    richdocLink: {
      setRichdocLink: (href: string) => ReturnType
      unsetRichdocLink: () => ReturnType
    }
  }
}

export const RichdocLink = Mark.create({
  name: 'link',

  inclusive: false,

  addAttributes() {
    return {
      href: { default: null },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'a[href]',
        getAttrs: (element) => {
          const href = (element as HTMLElement).getAttribute('href') ?? ''
          return isAllowedRichDocUrl(href, 'link') ? { href } : false
        },
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    return ['a', HTMLAttributes, 0]
  },

  addCommands() {
    return {
      setRichdocLink:
        (href: string) =>
        ({ chain }) => {
          if (!isAllowedRichDocUrl(href, 'link')) return false
          return chain().setMark(this.name, { href }).run()
        },
      unsetRichdocLink:
        () =>
        ({ chain }) =>
          chain().unsetMark(this.name).run(),
    }
  },

  addPasteRules() {
    return [
      markPasteRule({
        find: BARE_URL_PATTERN,
        type: this.type,
        getAttributes: (match) => {
          const href = match[0] ?? ''
          return isAllowedRichDocUrl(href, 'link') ? { href } : false
        },
      }),
    ]
  },
})
