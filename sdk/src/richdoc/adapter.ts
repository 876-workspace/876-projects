import type {
  RichDocExportResult,
  RichDocImportResult,
} from './markdown-contracts.js'
import type { RichDoc } from './schema.js'
import type { RichDocValidation } from './validate.js'

/**
 * Engine-agnostic adapter boundary. Conversion, validation and rendering
 * always use the shared 876-owned implementations; native editor state stays
 * inside the adapter and is never persisted or sent to APIs.
 */
export interface RichDocAdapter<TNative = unknown> {
  /** Engine identifier, e.g. 'editorjs' or 'tiptap'. */
  readonly engine: string

  /** Markdown interchange via the shared loss-reporting importer. */
  importMarkdown(
    markdown: string,
    options?: { createId?: () => string }
  ): RichDocImportResult

  /** Optional HTML import; storing scripts in text is never allowed. */
  importHtml?: (
    html: string,
    options?: { createId?: () => string }
  ) => RichDocImportResult

  /** Normalize native editor state to canonical RichDoc. */
  normalize(native: TNative): RichDoc

  /** Serialize canonical RichDoc to native editor state. */
  toNative(doc: RichDoc): TNative

  /** Markdown export via the shared loss-reporting exporter. */
  toMarkdown(
    doc: RichDoc,
    options?: {
      artifactUrl?: (artifactId: string, artifactVersion: number) => string
    }
  ): RichDocExportResult

  /** Deterministic safe static HTML via the shared renderer. */
  toHtml(doc: RichDoc): string

  /** Semantic plain text without executable source. */
  toPlainText(doc: RichDoc): string

  /** Canonical validation with typed issues. */
  validate(doc: unknown): RichDocValidation
}
