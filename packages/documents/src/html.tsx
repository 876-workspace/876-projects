import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { footerPageNumberVisible } from '@876/core/document-templates'

import {
  TemplatedDocument,
  type TemplatedDocumentProps,
} from './templated-document'
import { TEMPLATED_DOCUMENT_CSS } from './styles'

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case '&':
        return '&amp;'
      case '<':
        return '&lt;'
      case '>':
        return '&gt;'
      case '"':
        return '&quot;'
      default:
        return '&#39;'
    }
  })
}

export function renderDocumentHtml({
  title,
  lang = 'en',
  fontFaceCss,
  ...props
}: TemplatedDocumentProps & {
  title: string
  lang?: string
  fontFaceCss?: string
}): string {
  const { paperSize, orientation, margins } = props.settings.general
  const size = paperSize.startsWith('receipt-')
    ? `${paperSize.slice(8)} auto`
    : `${paperSize} ${orientation}`
  const bottom =
    props.pdfMode &&
    (footerPageNumberVisible(props.settings.footer) ||
      /%page\.(number|count)%/.test(props.settings.footer.content))
      ? Math.max(margins.bottom, 0.5)
      : margins.bottom
  const page = `@page { size: ${size}; margin: ${margins.top}in ${margins.right}in ${bottom}in ${margins.left}in; }`
  const body = renderToStaticMarkup(createElement(TemplatedDocument, props))
  return `<!doctype html><html lang="${escapeHtml(lang)}"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>${fontFaceCss ? `<style>${fontFaceCss}</style>` : ''}<style>${TEMPLATED_DOCUMENT_CSS}\n${page}</style></head><body>${body}</body></html>`
}
