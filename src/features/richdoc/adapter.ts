import type { JSONContent } from '@tiptap/core'
import {
  exportMarkdown,
  importMarkdown,
  richDocToPlainText,
  richDocToStaticHtml,
  validateRichDoc,
  type RichDoc,
  type RichDocAdapter,
  type RichDocExportResult,
  type RichDocImportResult,
  type RichDocValidation,
} from '@876/projects/richdoc'

import { richDocToTiptap, tiptapToRichDoc } from './tiptap/convert.js'

/**
 * Production Tiptap adapter. Native state is Tiptap JSONContent and never
 * leaves the editor host: persistence and APIs receive canonical RichDoc or
 * the service-owned Markdown projection only.
 */
export function createTiptapRichDocAdapter(): RichDocAdapter<JSONContent> {
  return {
    engine: 'tiptap',

    importMarkdown(
      markdown: string,
      options?: { createId?: () => string }
    ): RichDocImportResult {
      return importMarkdown(markdown, options ?? {})
    },

    normalize(native: JSONContent): RichDoc {
      return tiptapToRichDoc(native)
    },

    toNative(doc: RichDoc): JSONContent {
      return richDocToTiptap(doc)
    },

    toMarkdown(
      doc: RichDoc,
      options?: {
        artifactUrl?: (artifactId: string, artifactVersion: number) => string
      }
    ): RichDocExportResult {
      return exportMarkdown(doc, options ?? {})
    },

    toHtml(doc: RichDoc): string {
      return richDocToStaticHtml(doc)
    },

    toPlainText(doc: RichDoc): string {
      return richDocToPlainText(doc)
    },

    validate(doc: unknown): RichDocValidation {
      return validateRichDoc(doc)
    },
  }
}
