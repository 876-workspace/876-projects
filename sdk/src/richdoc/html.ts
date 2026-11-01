import type { RichDoc, RichDocBlock, RichDocRichText } from './schema.js'
import { isAllowedRichDocUrl } from './urls.js'
import { resolveExhibit } from '../exhibits/catalog.js'
import { escapeHtml } from './escape.js'

/**
 * Shared safe static HTML renderer. Output is generated from the validated
 * RichDoc model with escaping, never parsed from HTML: there is no script,
 * SVG, event handler, inline style or unsafe URL by construction, and URLs
 * are re-validated at render time as defense in depth.
 */

export interface RichDocHtmlOptions {
  /** Shift heading levels under a page title; capped at h6. */
  headingOffset?: 0 | 1 | 2
  /** Append a same-page anchor link to each heading. Off by default so
   * existing consumers keep byte-identical output. */
  headingAnchors?: boolean
  /** Make scrollable regions (code, tables) keyboard reachable. Off by
   * default so existing consumers keep byte-identical output. */
  focusableScrollers?: boolean
}

function safeUrl(url: unknown, kind: 'link' | 'media'): string | null {
  if (!isAllowedRichDocUrl(url, kind) || typeof url !== 'string') return null
  return escapeHtml(url.trim())
}

function renderInline(nodes: RichDocRichText): string {
  return nodes
    .map((node) => {
      if (node.type === 'mention') {
        return `<span class="rd-mention" data-user-id="${escapeHtml(node.userId)}">@${escapeHtml(node.label)}</span>`
      }
      let out = escapeHtml(node.text).replace(/\n/g, '<br>')
      const marks = node.marks ?? []
      const has = (type: string): boolean =>
        marks.some((mark) => mark.type === type)
      if (has('code')) out = `<code class="rd-code-inline">${out}</code>`
      if (has('strike')) out = `<del>${out}</del>`
      if (has('italic')) out = `<em>${out}</em>`
      if (has('bold')) out = `<strong>${out}</strong>`
      const link = marks.find((mark) => mark.type === 'link')
      if (link?.type === 'link') {
        const href = safeUrl(link.href, 'link')
        if (href)
          out = `<a class="rd-link" href="${href}" rel="noopener">${out}</a>`
      }
      return out
    })
    .join('')
}

interface HtmlListItem {
  content: RichDocRichText
  children: HtmlListItem[]
  checked?: boolean
}

function renderListItems(items: HtmlListItem[], checklist: boolean): string {
  return items
    .map((item) => {
      const content = checklist
        ? `<label class="rd-task"><input type="checkbox" disabled${item.checked === true ? ' checked' : ''}><span>${renderInline(item.content)}</span></label>`
        : renderInline(item.content)
      const children =
        (item.children ?? []).length > 0
          ? `<ul class="rd-list">${renderListItems(item.children ?? [], checklist)}</ul>`
          : ''
      return `<li>${content}${children}</li>`
    })
    .join('')
}

function blockClasses(block: RichDocBlock, extra = ''): string {
  const attrs = (block.attrs ?? {}) as {
    collapsed?: boolean
    alignment?: string
  }
  const classes = [`rd-block rd-${block.type}`]
  if (extra) classes.push(extra)
  if (attrs.alignment) classes.push(`rd-align-${attrs.alignment}`)
  if (attrs.collapsed === true) classes.push('rd-collapsed')
  return classes.join(' ')
}

function blockOpen(
  block: RichDocBlock,
  tag: string,
  extra = '',
  attrs: Record<string, string | number> = {}
): string {
  const collapsed =
    (block.attrs as { collapsed?: boolean } | undefined)?.collapsed === true
  const extraAttrs = Object.entries(attrs)
    .map(([key, value]) => ` ${key}="${escapeHtml(String(value))}"`)
    .join('')
  return (
    `<${tag} class="${blockClasses(block, extra)}" data-block="${escapeHtml(block.type)}" id="rd-${escapeHtml(block.id)}"` +
    (collapsed ? ' data-collapsed="true"' : '') +
    extraAttrs +
    '>'
  )
}

function renderBlock(block: RichDocBlock, options: RichDocHtmlOptions): string {
  const data = block.data as Record<string, unknown>
  const inline = (value: unknown): string =>
    renderInline((value ?? []) as RichDocRichText)
  const tab = options.focusableScrollers ? ' tabindex="0"' : ''

  switch (block.type) {
    case 'exhibit': {
      const resolved = resolveExhibit(block)
      const content = resolved
        ? resolved.definition.toStaticHtml(resolved.data)
        : `<p>${escapeHtml(block.data.projection?.title ?? 'Exhibit unavailable')}</p><p>${escapeHtml(block.data.projection?.text ?? '')}</p>`
      const caption = block.data.caption
        ? `<figcaption>${escapeHtml(block.data.caption)}</figcaption>`
        : ''
      const evidence = block.data.evidence
        ? `<p>${[
            block.data.evidence.kind,
            block.data.evidence.source,
            block.data.evidence.asOf,
          ]
            .filter((s): s is string => Boolean(s))
            .map(escapeHtml)
            .join(' · ')}</p>`
        : ''
      return `${blockOpen(block, 'figure', block.data.width === 'wide' ? 'rd-wide' : '', { 'data-exhibit': block.data.exhibit, 'data-block-id': block.id })}${content}${caption}${evidence}</figure>`
    }
    case 'paragraph':
      return `${blockOpen(block, 'p')}${inline(data.content)}</p>`
    case 'heading': {
      const level = Math.min(
        6,
        (data.level as number) + (options.headingOffset ?? 0)
      )
      const anchor = options.headingAnchors
        ? `<a class="rd-anchor" href="#rd-${escapeHtml(block.id)}" aria-label="Link to this section"><span aria-hidden="true">#</span></a>`
        : ''
      return `${blockOpen(block, `h${level}`)}${inline(data.content)}${anchor}</h${level}>`
    }
    case 'bulleted-list':
      return `${blockOpen(block, 'ul', 'rd-list')}${renderListItems(data.items as HtmlListItem[], false)}</ul>`
    case 'numbered-list': {
      const start = (data.start as number | undefined) ?? 1
      return `${blockOpen(block, 'ol', 'rd-list', start !== 1 ? { start } : {})}${renderListItems(data.items as HtmlListItem[], false)}</ol>`
    }
    case 'checklist':
      return `${blockOpen(block, 'ul', 'rd-list')}${renderListItems(data.items as HtmlListItem[], true)}</ul>`
    case 'quote': {
      const attribution =
        typeof data.attribution === 'string'
          ? `<footer>— ${escapeHtml(data.attribution)}</footer>`
          : ''
      return `${blockOpen(block, 'blockquote')}<p>${inline(data.content)}</p>${attribution}</blockquote>`
    }
    case 'divider':
      return blockOpen(block, 'hr')
    case 'callout': {
      const tone = escapeHtml((data.tone as string) ?? 'info')
      const title =
        data.title !== undefined
          ? `<p class="rd-callout-title">${inline(data.title)}</p>`
          : ''
      return `${blockOpen(block, 'aside', `rd-tone-${tone}`)}${title}<p>${inline(data.content)}</p></aside>`
    }
    case 'code': {
      const language =
        typeof data.language === 'string'
          ? ` rd-lang-${escapeHtml(data.language)}`
          : ''
      const filename =
        typeof data.filename === 'string'
          ? `<div class="rd-filename">${escapeHtml(data.filename)}</div>`
          : ''
      return `${blockOpen(block, 'figure', 'rd-code-block')}${filename}<pre class="rd-code"${tab}><code class="rd-code${language}">${escapeHtml((data.source as string) ?? '')}</code></pre></figure>`
    }
    case 'table': {
      const columns = data.columns as {
        header: RichDocRichText
        align?: string
      }[]
      const rows = data.rows as { cells: RichDocRichText[] }[]
      const head = `<thead><tr>${columns
        .map(
          (column) =>
            `<th scope="col"${column.align ? ` class="rd-align-${escapeHtml(column.align)}"` : ''}>${inline(column.header)}</th>`
        )
        .join('')}</tr></thead>`
      const body = `<tbody>${rows
        .map(
          (row) =>
            `<tr>${row.cells.map((cell) => `<td>${inline(cell)}</td>`).join('')}</tr>`
        )
        .join('')}</tbody>`
      const caption =
        data.caption !== undefined
          ? `<caption>${inline(data.caption)}</caption>`
          : ''
      return `${blockOpen(block, 'div', 'rd-table-scroll', options.focusableScrollers ? { tabindex: 0 } : {})}<table class="rd-table">${caption}${head}${body}</table></div>`
    }
    case 'image': {
      const src = safeUrl(data.url, 'media')
      if (!src) {
        return `${blockOpen(block, 'figure', 'rd-unavailable')}<p>Image unavailable.</p></figure>`
      }
      const dims =
        `${typeof data.width === 'number' ? ` width="${data.width}"` : ''}` +
        `${typeof data.height === 'number' ? ` height="${data.height}"` : ''}`
      const caption =
        data.caption !== undefined
          ? `<figcaption>${inline(data.caption)}</figcaption>`
          : ''
      return `${blockOpen(block, 'figure')}<img class="rd-image" src="${src}" alt="${escapeHtml((data.alt as string) ?? '')}" loading="lazy"${dims}>${caption}</figure>`
    }
    case 'attachment': {
      const href = safeUrl(data.url, 'media')
      const name = escapeHtml((data.filename as string) ?? 'Attachment')
      if (!href) {
        return `${blockOpen(block, 'p', 'rd-unavailable')}Attachment unavailable: ${name}</p>`
      }
      return `${blockOpen(block, 'p')}<a class="rd-link" href="${href}" rel="noopener">${name}</a></p>`
    }
    case 'bookmark': {
      const href = safeUrl(data.url, 'link')
      const title = escapeHtml(
        (data.title as string | undefined) ?? (data.url as string) ?? 'Bookmark'
      )
      const description =
        typeof data.description === 'string'
          ? `<p>${escapeHtml(data.description)}</p>`
          : ''
      const site =
        typeof data.siteName === 'string'
          ? `<p class="rd-site">${escapeHtml(data.siteName)}</p>`
          : ''
      const link = href
        ? `<a class="rd-link" href="${href}" rel="noopener">${title}</a>`
        : title
      return `${blockOpen(block, 'aside')}<p>${link}</p>${description}${site}</aside>`
    }
    case 'mermaid': {
      const title =
        data.title !== undefined
          ? `<p><strong>${inline(data.title)}</strong></p>`
          : ''
      const description =
        data.description !== undefined
          ? `<p>${inline(data.description)}</p>`
          : ''
      return `${blockOpen(block, 'figure')}${title}${description}<pre class="rd-code"${tab}><code class="rd-code rd-lang-mermaid">${escapeHtml((data.source as string) ?? '')}</code></pre></figure>`
    }
    case 'reference': {
      const fallback = data.fallback as { title: string; summary?: string }
      const summary =
        typeof fallback.summary === 'string'
          ? `<p>${escapeHtml(fallback.summary)}</p>`
          : ''
      return (
        `${blockOpen(block, 'aside', 'rd-ref')}` +
        `<p class="rd-ref-kind">${escapeHtml(data.targetType as string)}</p>` +
        `<p><span data-target-type="${escapeHtml(data.targetType as string)}" data-target-id="${escapeHtml(data.targetId as string)}">${escapeHtml(fallback.title)}</span></p>` +
        `${summary}</aside>`
      )
    }
    case 'decision': {
      const when =
        typeof data.decidedAt === 'number'
          ? ` <time datetime="${new Date(data.decidedAt * 1000).toISOString()}">${escapeHtml(new Date(data.decidedAt * 1000).toISOString().slice(0, 10))}</time>`
          : ''
      const by =
        typeof data.decidedBy === 'string'
          ? ` <span>by ${escapeHtml(data.decidedBy)}</span>`
          : ''
      const options = (
        data.options as { label: string; description?: string }[] | undefined
      )
        ?.map(
          (o) =>
            `<li>${escapeHtml(o.label)}${o.description ? `: ${escapeHtml(o.description)}` : ''}</li>`
        )
        .join('')
      return `${blockOpen(block, 'section')}<p><strong>${inline(data.title)}</strong> <span class="rd-status" data-status="${escapeHtml(data.status as string)}">${escapeHtml(data.status as string)}</span>${by}${when}</p><p>${inline(data.content)}</p>${options ? `<ul>${options}</ul>` : ''}</section>`
    }
    case 'risk': {
      const mitigation =
        data.mitigation !== undefined
          ? `<p><strong>Mitigation:</strong> ${inline(data.mitigation)}</p>`
          : ''
      return `${blockOpen(block, 'section')}<p><strong>${inline(data.title)}</strong> <span class="rd-severity" data-severity="${escapeHtml(data.severity as string)}">${escapeHtml(data.severity as string)}</span></p><p>${inline(data.content)}</p>${mitigation}</section>`
    }
    case 'assumption':
      return `${blockOpen(block, 'section')}<p><strong>${escapeHtml(data.kind as string)}</strong> <span class="rd-status" data-status="${escapeHtml(data.status as string)}">${escapeHtml(data.status as string)}</span></p><p>${inline(data.content)}</p></section>`
    case 'acceptance-criteria':
    case 'verification': {
      const items = (
        data.items as { content: RichDocRichText; status: string }[]
      )
        .map(
          (item) =>
            `<li><span class="rd-status" data-status="${escapeHtml(item.status)}">${escapeHtml(item.status)}</span> ${inline(item.content)}</li>`
        )
        .join('')
      return `${blockOpen(block, 'ul', 'rd-checks')}${items}</ul>`
    }
    case 'dependency': {
      const note = data.note !== undefined ? `<p>${inline(data.note)}</p>` : ''
      return (
        `${blockOpen(block, 'aside')}` +
        `<p><span class="rd-kind" data-kind="${escapeHtml(data.kind as string)}">${escapeHtml(data.kind as string)}</span> ` +
        `<span data-target-type="${escapeHtml(data.targetType as string)}" data-target-id="${escapeHtml(data.targetId as string)}">${escapeHtml(data.fallbackTitle as string)}</span></p>` +
        `${note}</aside>`
      )
    }
    case 'code-reference':
    case 'file-reference': {
      const fallback = data.fallback as { title: string; snippet?: string }
      const snippet =
        typeof fallback.snippet === 'string'
          ? `<pre class="rd-code"${tab}><code class="rd-code">${escapeHtml(fallback.snippet)}</code></pre>`
          : ''
      const lineRange =
        typeof data.startLine === 'number'
          ? `#L${data.startLine}${typeof data.endLine === 'number' ? `-L${data.endLine}` : ''}`
          : ''
      const symbol =
        typeof data.symbol === 'string' ? ` (${escapeHtml(data.symbol)})` : ''
      const repo =
        typeof data.repository === 'string'
          ? `<p><code class="rd-code-inline">${escapeHtml(data.repository)}</code>${typeof data.ref === 'string' ? ` @ <code class="rd-code-inline">${escapeHtml(data.ref)}</code>` : ''}</p>`
          : ''
      return `${blockOpen(block, 'aside', 'rd-source-ref')}<p><code class="rd-code-inline">${escapeHtml((data.path as string) ?? '')}${escapeHtml(lineRange)}</code>${symbol}</p>${repo}<p>${escapeHtml(fallback.title)}</p>${snippet}</aside>`
    }
    case 'timeline': {
      const title =
        data.title !== undefined
          ? `<p><strong>${inline(data.title)}</strong></p>`
          : ''
      const entries = (
        data.entries as {
          label: RichDocRichText
          at?: number
          status?: string
        }[]
      )
        .map((entry) => {
          const when =
            typeof entry.at === 'number'
              ? `<time datetime="${new Date(entry.at * 1000).toISOString()}">${escapeHtml(new Date(entry.at * 1000).toISOString().slice(0, 10))}</time> `
              : ''
          const status = entry.status
            ? ` <span class="rd-status" data-status="${escapeHtml(entry.status)}">${escapeHtml(entry.status)}</span>`
            : ''
          return `<li>${when}${inline(entry.label)}${status}</li>`
        })
        .join('')
      return `${blockOpen(block, 'section')}${title}<ol class="rd-timeline">${entries}</ol></section>`
    }
    case 'architecture': {
      const title =
        data.title !== undefined
          ? `<p><strong>${inline(data.title)}</strong></p>`
          : ''
      const summary =
        data.summary !== undefined ? `<p>${inline(data.summary)}</p>` : ''
      const nodes = (
        data.nodes as { key: string; label: string; kind?: string }[]
      )
        .map(
          (node) =>
            `<li><code class="rd-code-inline">${escapeHtml(node.key)}</code> ${escapeHtml(node.label)}${node.kind ? ` (${escapeHtml(node.kind)})` : ''}</li>`
        )
        .join('')
      const flows = (
        (data.flows ?? []) as { from: string; to: string; label?: string }[]
      )
        .map(
          (flow) =>
            `<li><code class="rd-code-inline">${escapeHtml(flow.from)}</code> → <code class="rd-code-inline">${escapeHtml(flow.to)}</code>${flow.label ? `: ${escapeHtml(flow.label)}` : ''}</li>`
        )
        .join('')
      return `${blockOpen(block, 'section')}${title}${summary}<ul class="rd-list">${nodes}</ul>${flows.length > 0 ? `<ul class="rd-list rd-flows">${flows}</ul>` : ''}</section>`
    }
    case 'comparison': {
      const title =
        data.title !== undefined
          ? `<p><strong>${inline(data.title)}</strong></p>`
          : ''
      const columns = (
        data.columns as { heading: RichDocRichText; items: RichDocRichText[] }[]
      )
        .map(
          (column) =>
            `<section class="rd-compare-col"><p><strong>${inline(column.heading)}</strong></p><ul class="rd-list">${column.items.map((item) => `<li>${inline(item)}</li>`).join('')}</ul></section>`
        )
        .join('')
      return `${blockOpen(block, 'section')}${title}${columns}</section>`
    }
    case 'before-after': {
      const title =
        data.title !== undefined
          ? `<p><strong>${inline(data.title)}</strong></p>`
          : ''
      const before = data.before as { label?: string; content: RichDocRichText }
      const after = data.after as { label?: string; content: RichDocRichText }
      return `${blockOpen(block, 'section')}${title}<section class="rd-before"><p><strong>${escapeHtml(before.label ?? 'Before')}</strong></p><p>${inline(before.content)}</p></section><section class="rd-after"><p><strong>${escapeHtml(after.label ?? 'After')}</strong></p><p>${inline(after.content)}</p></section></section>`
    }
    case 'implementation-sequence': {
      const title =
        data.title !== undefined
          ? `<p><strong>${inline(data.title)}</strong></p>`
          : ''
      const steps = (
        data.steps as {
          label: RichDocRichText
          detail?: RichDocRichText
          status?: string
        }[]
      )
        .map((step) => {
          const status = step.status
            ? ` <span class="rd-status" data-status="${escapeHtml(step.status)}">${escapeHtml(step.status)}</span>`
            : ''
          const detail =
            step.detail !== undefined ? `<p>${inline(step.detail)}</p>` : ''
          return `<li><p>${inline(step.label)}${status}</p>${detail}</li>`
        })
        .join('')
      return `${blockOpen(block, 'section')}${title}<ol class="rd-sequence">${steps}</ol></section>`
    }
    case 'api-sample': {
      const title =
        data.title !== undefined
          ? `<p><strong>${inline(data.title)}</strong></p>`
          : ''
      const requestLine =
        data.method !== undefined || data.endpoint !== undefined
          ? `<p><code class="rd-code-inline">${escapeHtml((data.method as string | undefined) ?? 'GET')} ${escapeHtml((data.endpoint as string | undefined) ?? '/')}</code></p>`
          : ''
      const language =
        typeof data.language === 'string'
          ? ` rd-lang-${escapeHtml(data.language)}`
          : ''
      const samples = (['request', 'response'] as const)
        .filter(
          (key) =>
            typeof data[key] === 'string' && (data[key] as string).length > 0
        )
        .map(
          (key) =>
            `<figure class="rd-code-block"><figcaption>${key}</figcaption><pre class="rd-code"${tab}><code class="rd-code${language}">${escapeHtml(data[key] as string)}</code></pre></figure>`
        )
        .join('')
      return `${blockOpen(block, 'section')}${title}${requestLine}${samples}</section>`
    }
    case 'ui-mockup': {
      const title =
        data.title !== undefined
          ? `<p><strong>${inline(data.title)}</strong></p>`
          : ''
      const description =
        data.description !== undefined
          ? `<p>${inline(data.description)}</p>`
          : ''
      const annotations = (
        (data.annotations ?? []) as { label: string; note?: string }[]
      )
        .map(
          (annotation) =>
            `<li>${escapeHtml(annotation.label)}${annotation.note ? `: ${escapeHtml(annotation.note)}` : ''}</li>`
        )
        .join('')
      return `${blockOpen(block, 'figure', 'rd-mockup')}${title}${description}<p class="rd-viewport" data-viewport="${escapeHtml(data.viewport as string)}">${escapeHtml(data.viewport as string)}</p>${annotations.length > 0 ? `<ul class="rd-list">${annotations}</ul>` : ''}</figure>`
    }
    case 'change-summary': {
      const title =
        data.title !== undefined
          ? `<p><strong>${inline(data.title)}</strong></p>`
          : ''
      const changes = (
        data.changes as { kind: string; summary: RichDocRichText }[]
      )
        .map(
          (change) =>
            `<li><span class="rd-kind" data-kind="${escapeHtml(change.kind)}">${escapeHtml(change.kind)}</span> ${inline(change.summary)}</li>`
        )
        .join('')
      return `${blockOpen(block, 'section', 'rd-changes')}${title}<ul class="rd-list">${changes}</ul></section>`
    }
    case 'interactive-html': {
      const preview =
        typeof data.previewUrl === 'string' &&
        isAllowedRichDocUrl(data.previewUrl, 'media')
          ? `<img class="rd-image" src="${escapeHtml((data.previewUrl as string).trim())}" alt="${escapeHtml((data.title as string) ?? '')}" loading="lazy">`
          : ''
      const description =
        typeof data.description === 'string'
          ? `<p>${escapeHtml(data.description)}</p>`
          : ''
      return (
        `${blockOpen(block, 'aside', 'rd-artifact')}` +
        `<p><strong>${escapeHtml((data.title as string) ?? 'Interactive artifact')}</strong></p>` +
        `${description}${preview}` +
        `<p><span data-artifact="${escapeHtml((data.artifactId as string) ?? '')}" data-artifact-version="${typeof data.artifactVersion === 'number' ? data.artifactVersion : 0}">Open artifact</span></p></aside>`
      )
    }
    default:
      return ''
  }
}

/** Deterministic semantic static HTML for one document. */
export function richDocToStaticHtml(
  doc: RichDoc,
  options: RichDocHtmlOptions = {}
): string {
  return `<article class="rd-doc">${doc.blocks.map((block) => renderBlock(block, options)).join('')}</article>`
}
