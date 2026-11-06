import type { RichDoc } from './schema.js'

/**
 * Markdown interchange with disclosed loss. Import and export never silently
 * drop or invent content: every unsupported or degraded construct produces a
 * loss entry, and historical Markdown round-trips byte-visible through those
 * entries rather than through quiet normalization.
 */

/**
 * Version of the RichDoc → Markdown projection (`exportMarkdown`). Reported
 * by plan exports as `richdoc-markdown/<version>` so consumers can tell
 * which converter produced a projected body. Bump when projection output
 * changes; the RichDoc schema version (`RICHDOC_VERSION`) is tracked
 * separately on each stored document.
 */
export const RICHDOC_MARKDOWN_CONVERTER_VERSION = 2 as const

export type RichDocLossCode =
  | 'markdown/unsupported-block'
  | 'markdown/unsupported-inline'
  | 'markdown/degraded'
  | 'markdown/export-loss'
  | 'markdown/losses-truncated'

export interface RichDocLoss {
  code: RichDocLossCode
  message: string
  /** 1-based input line for imports; omitted for exports. */
  line?: number
  snippet?: string
  blockId?: string
  blockType?: string
}

export interface RichDocImportResult {
  doc: RichDoc
  losses: RichDocLoss[]
}

export interface RichDocExportResult {
  markdown: string
  losses: RichDocLoss[]
}

export interface RichDocMarkdownOptions {
  createId?: () => string
}

export const RICHDOC_MAX_LOSSES = 200

export function pushLoss(losses: RichDocLoss[], loss: RichDocLoss): void {
  if (losses.length >= RICHDOC_MAX_LOSSES) return
  losses.push(loss)
  if (losses.length === RICHDOC_MAX_LOSSES) {
    losses.push({
      code: 'markdown/losses-truncated',
      message: `Further losses omitted after ${RICHDOC_MAX_LOSSES} entries.`,
    })
  }
}
