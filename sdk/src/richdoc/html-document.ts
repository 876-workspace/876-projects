/**
 * Standalone HTML export documents (E1). Builds on the A2 static renderer:
 * the body HTML comes from `richDocToStaticHtml` unchanged, and this module
 * adds only the deterministic document shell — metadata, heading TOC with
 * anchors to the renderer's stable block ids, scoped styles (responsive,
 * print, reduced motion), and a native details/summary export record.
 * No JavaScript is ever emitted; assert with `assertNoExportScript`.
 */
import type { RichDoc } from './schema.js'
import { richDocToPlainText } from './text.js'

export const RICHDOC_HTML_CONVERTER_VERSION = 'richdoc-html/1'

/**
 * Table-of-contents entries for h1–h3 blocks. Anchors match the A2
 * renderer's stable `rd-<blockId>` element ids.
 */
export function extractExportHeadings(doc: RichDoc): RichDocExportHeading[] {
  const headings: RichDocExportHeading[] = []
  for (const block of doc.blocks) {
    if (block.type !== 'heading') continue
    const level = (block.data as { level?: unknown }).level
    if (typeof level !== 'number' || level < 1 || level > 3) continue
    const text = richDocToPlainText({
      schema: '876.richdoc',
      version: 1,
      blocks: [block],
    } as RichDoc)
    headings.push({ id: `rd-${block.id}`, level, text })
  }
  return headings
}

export interface RichDocExportHeading {
  id: string
  level: number
  text: string
}

export interface RichDocExportShell {
  title: string
  /** Body HTML from `richDocToStaticHtml`. */
  bodyHtml: string
  headings: RichDocExportHeading[]
  revisionId: string
  sourceFormat: 'markdown' | 'richdoc'
  converterVersion: string
  exportedAt: string
  webUrl: string
  disclosures: string[]
}

const EXPORT_CSS = [
  ':root{color-scheme:light dark;--rd-fg:#1a1a1a;--rd-bg:#fff;--rd-muted:#5c5c5c;--rd-line:#d8d8d8;--rd-accent:#0b5fff}',
  '@media (prefers-color-scheme:dark){:root{--rd-fg:#e8e8e8;--rd-bg:#121212;--rd-muted:#a8a8a8;--rd-line:#3a3a3a;--rd-accent:#7aa5ff}}',
  '*{box-sizing:border-box}body{margin:0;background:var(--rd-bg);color:var(--rd-fg);font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}',
  '.rd-export{max-width:44rem;margin:0 auto;padding:1.5rem 1rem 4rem}',
  '.rd-skip{position:absolute;left:-9999px}.rd-skip:focus{position:static;display:block;padding:.5rem}',
  'header.rd-head{border-bottom:1px solid var(--rd-line);margin-bottom:1.5rem;padding-bottom:1rem}',
  'header.rd-head h1{font-size:1.75rem;margin:0 0 .25rem}',
  'header.rd-head p{margin:.125rem 0;color:var(--rd-muted);font-size:.875rem}',
  'nav.rd-toc{border:1px solid var(--rd-line);border-radius:.5rem;padding:.75rem 1rem;margin:0 0 1.5rem}',
  'nav.rd-toc h2{font-size:.875rem;margin:0 0 .5rem;text-transform:uppercase;letter-spacing:.04em;color:var(--rd-muted)}',
  'nav.rd-toc ol{margin:0;padding-left:1.25rem}',
  'nav.rd-toc li{margin:.125rem 0}nav.rd-toc a{color:var(--rd-accent);text-decoration:none}nav.rd-toc a:hover{text-decoration:underline}',
  '.rd-body img{max-width:100%;height:auto}.rd-body table{display:block;overflow-x:auto;border-collapse:collapse}',
  '.rd-body pre{overflow-x:auto}.rd-body figure{margin:1rem 0}',
  'details.rd-record{border:1px solid var(--rd-line);border-radius:.5rem;padding:.75rem 1rem;margin-top:2rem}',
  'details.rd-record summary{cursor:pointer;font-weight:600}',
  'footer.rd-foot{margin-top:2rem;color:var(--rd-muted);font-size:.75rem}',
  '@media print{.rd-export{max-width:none;padding:0}nav.rd-toc,details.rd-record{break-inside:avoid}header.rd-head{border:none}}',
  '@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important;scroll-behavior:auto!important}}',
].join('\n')

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function renderExportDocument(shell: RichDocExportShell): string {
  const toc =
    shell.headings.length > 0
      ? `<nav class="rd-toc" aria-label="Contents"><h2>Contents</h2><ol>${shell.headings
          .map(
            (heading) =>
              `<li><a href="#${escapeHtmlAttr(heading.id)}">${escapeHtmlAttr(heading.text) || '(untitled)'}</a></li>`
          )
          .join('')}</ol></nav>`
      : ''
  const disclosures =
    shell.disclosures.length > 0
      ? `<ul>${shell.disclosures.map((item) => `<li>${escapeHtmlAttr(item)}</li>`).join('')}</ul>`
      : '<p>None. This file needs no network access to render.</p>'
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escapeHtmlAttr(shell.title)}</title>`,
    '<style>',
    EXPORT_CSS,
    '</style>',
    '</head>',
    '<body>',
    '<div class="rd-export">',
    '<a class="rd-skip" href="#rd-content">Skip to content</a>',
    '<header class="rd-head">',
    `<h1>${escapeHtmlAttr(shell.title)}</h1>`,
    `<p>Source: <a href="${escapeHtmlAttr(shell.webUrl)}" rel="noopener">${escapeHtmlAttr(shell.webUrl)}</a></p>`,
    '</header>',
    toc,
    `<main class="rd-body" id="rd-content">${shell.bodyHtml}</main>`,
    '<details class="rd-record"><summary>Export record</summary>',
    `<p>Revision <code>${escapeHtmlAttr(shell.revisionId)}</code> · source ${escapeHtmlAttr(shell.sourceFormat)} · converter ${escapeHtmlAttr(shell.converterVersion)} · exported ${escapeHtmlAttr(shell.exportedAt)}</p>`,
    '<h2>External references</h2>',
    disclosures,
    '</details>',
    `<footer class="rd-foot"><p>Exported from 876 Projects. Converter ${escapeHtmlAttr(shell.converterVersion)}.</p></footer>`,
    '</div>',
    '</body>',
    '</html>',
    '',
  ].join('\n')
}

/** Throws when the document contains executable script markup. */
export function assertNoExportScript(html: string): void {
  if (/<script[\s>]/i.test(html) || /<iframe[\s>]/i.test(html)) {
    throw new Error('richdoc/export-script-detected')
  }
}
