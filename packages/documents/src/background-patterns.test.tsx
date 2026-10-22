import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DEFAULT_BRANDING } from '@876/core/branding'
import type { DocumentTemplateSettings } from '@876/core/document-templates'
import {
  DOCUMENT_BACKGROUND_PATTERNS,
  resolveDocumentTemplate,
} from '@876/core/document-templates'

import {
  backgroundPatternCss,
  backgroundPatternStyle,
  backgroundPatternSvg,
  type DrawnBackgroundPattern,
} from './background-patterns'
import { sampleDocumentFor } from './sample-document'
import { TemplatedDocument } from './templated-document'

const DRAWN = DOCUMENT_BACKGROUND_PATTERNS.filter(
  (pattern): pattern is DrawnBackgroundPattern => pattern !== 'none'
)

function settings(
  overrides?: (draft: DocumentTemplateSettings) => void
): DocumentTemplateSettings {
  const draft = structuredClone(
    resolveDocumentTemplate('standard', 'invoice', {})
  )
  overrides?.(draft)
  return draft
}

function renderDocument(
  overrides?: (draft: DocumentTemplateSettings) => void,
  imageUrls?: Record<string, string>
) {
  return render(
    <TemplatedDocument
      layout="standard"
      documentType="invoice"
      settings={settings(overrides)}
      branding={{ ...DEFAULT_BRANDING, accentColor: '#1d4ed8' }}
      document={sampleDocumentFor('invoice')}
      imageUrls={imageUrls}
    />
  )
}

function patternedBlocks(container: HTMLElement) {
  return [...container.querySelectorAll<HTMLElement>('article div')].filter(
    (element) => element.style.backgroundImage.includes('svg')
  )
}

function decodedBackground(element: Element | null) {
  const value = (element as HTMLElement | null)?.style.backgroundImage ?? ''
  return decodeURIComponent(value)
}

describe('backgroundPatternSvg', () => {
  it.each(DRAWN)('draws %s as a well-formed SVG', (pattern) => {
    const svg = backgroundPatternSvg(pattern, '#1d4ed8', 0.12)
    const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml')

    expect(parsed.querySelector('parsererror')).toBeNull()
    expect(parsed.documentElement.tagName).toBe('svg')
    expect(parsed.querySelector('g')?.getAttribute('color')).toBe('#1d4ed8')
    expect(parsed.querySelector('g')?.getAttribute('opacity')).toBe('0.12')
  })

  it.each(DRAWN)('keeps %s coordinates to one decimal place', (pattern) => {
    const svg = backgroundPatternSvg(pattern, '#1d4ed8')
    const numbers = svg.match(/-?\d+\.\d+/g) ?? []

    for (const value of numbers)
      expect(value.split('.')[1]?.length).toBeLessThanOrEqual(1)
  })

  it('is deterministic across calls', () => {
    expect(backgroundPatternSvg('confetti', '#1d4ed8', 0.2)).toBe(
      backgroundPatternSvg('confetti', '#1d4ed8', 0.2)
    )
  })
})

describe('backgroundPatternStyle', () => {
  it('returns nothing for none', () => {
    expect(backgroundPatternStyle('none', 0.12, '#1d4ed8')).toBeNull()
    expect(backgroundPatternCss('none', 0.12, '#1d4ed8')).toBe('')
  })

  it('repeats tiles from the corner and pins corner art top-right', () => {
    expect(backgroundPatternStyle('dots', 0.12, '#1d4ed8')).toMatchObject({
      backgroundRepeat: 'repeat',
      backgroundPosition: '0 0',
      backgroundSize: '16px 16px',
    })
    expect(backgroundPatternStyle('arcs', 0.12, '#1d4ed8')).toMatchObject({
      backgroundRepeat: 'no-repeat',
      backgroundPosition: 'right top',
    })
  })

  it('serializes the same background for Chromium margin templates', () => {
    const style = backgroundPatternStyle('grid', 0.2, '#1d4ed8')
    const css = backgroundPatternCss('grid', 0.2, '#1d4ed8')

    expect(css).toBe(
      `background-image:${style?.backgroundImage};background-repeat:repeat;background-position:0 0;background-size:24px 24px`
    )
  })
})

describe('TemplatedDocument background patterns', () => {
  it('paints the page pattern in the brand accent when the template has none', () => {
    const { container } = renderDocument((draft) => {
      draft.general.backgroundPattern = 'waves'
      draft.general.backgroundPatternOpacity = 0.2
    })

    const background = decodedBackground(container.querySelector('article'))
    expect(background).toContain('color="#1d4ed8"')
    expect(background).toContain('opacity="0.2"')
  })

  it('prefers the template accent over the brand accent', () => {
    const { container } = renderDocument((draft) => {
      draft.general.accentColor = '#b45309'
      draft.general.backgroundPattern = 'dots'
    })

    expect(decodedBackground(container.querySelector('article'))).toContain(
      'color="#b45309"'
    )
  })

  it('lets an uploaded background image win over a pattern', () => {
    const { container } = renderDocument(
      (draft) => {
        draft.general.backgroundImageFileId = 'file_bg'
        draft.general.backgroundPattern = 'grid'
      },
      { file_bg: 'https://cdn.test/bg.png' }
    )

    const background = decodedBackground(container.querySelector('article'))
    expect(background).toContain('https://cdn.test/bg.png')
    expect(background).not.toContain('<svg')
  })

  it('renders no page pattern by default', () => {
    const { container } = renderDocument()

    expect(decodedBackground(container.querySelector('article'))).toBe('')
  })

  it('shows a header band that has only a pattern', () => {
    const { container } = renderDocument((draft) => {
      draft.header.show = true
      draft.header.content = ''
      draft.header.backgroundPattern = 'diagonal'
    })

    const bands = patternedBlocks(container)
    expect(bands).toHaveLength(1)
    expect(bands[0]?.textContent).toBe('')
    expect(bands[0]?.style.minHeight).toBe('3rem')
  })

  it('paints the footer band pattern', () => {
    const { container } = renderDocument((draft) => {
      draft.footer.show = true
      draft.footer.content = 'Thank you'
      draft.footer.backgroundPattern = 'mesh'
    })

    const bands = patternedBlocks(container)
    expect(bands).toHaveLength(1)
    expect(bands[0]?.textContent).toContain('Thank you')
    expect(bands[0]?.style.padding).toBe('0.5rem 0.75rem')
    expect(bands[0]?.style.minHeight).toBe('')
  })
})
