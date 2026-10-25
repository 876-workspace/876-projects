import {
  createRichDocBlockId,
  exportMarkdown,
  importMarkdown,
  parseRichDoc,
  type RichDoc,
  type RichDocLoss,
} from '@876/projects/richdoc'

export type RichDocProfile = 'plan' | 'comment'

export type MarkdownDraft = {
  doc: RichDoc
  losses: readonly RichDocLoss[]
}

export function markdownToRichDocDraft(
  markdown: string,
  createId: () => string = createRichDocBlockId
): MarkdownDraft {
  const result = importMarkdown(markdown, { createId })
  return { doc: result.doc, losses: result.losses }
}

export function richDocToMarkdownText(doc: RichDoc): MarkdownDraft {
  const result = exportMarkdown(doc)
  return { doc, losses: result.losses }
}

/**
 * Parse server-provided rich content defensively. Returns null when the
 * payload is missing or fails canonical validation so callers fall back to
 * the Markdown projection instead of rendering untrusted shapes.
 */
export function parseStoredRichDoc(content: unknown): RichDoc | null {
  if (content === null || content === undefined) return null
  try {
    return parseRichDoc(content)
  } catch {
    return null
  }
}

export function isRichFormat(contentFormat: unknown): boolean {
  return contentFormat === 'richdoc'
}

/** One-line human summary of interchange losses for explicit user disclosure. */
export function summarizeLosses(losses: readonly RichDocLoss[]): string | null {
  if (losses.length === 0) return null
  const codes = new Map<string, number>()
  for (const loss of losses) {
    codes.set(loss.code, (codes.get(loss.code) ?? 0) + 1)
  }
  const parts = [...codes.entries()].map(([code, count]) =>
    count > 1 ? `${code} (×${count})` : code
  )
  return `Converted with ${losses.length} approximation${losses.length === 1 ? '' : 's'}: ${parts.join(', ')}.`
}
