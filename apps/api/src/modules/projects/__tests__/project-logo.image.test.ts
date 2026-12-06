import { describe, expect, it } from 'vitest'
import { decodeProjectLogo } from '../project-logo.image.js'

function decodeSvg(content: string) {
  return decodeProjectLogo({
    contentType: 'image/svg+xml',
    base64: Buffer.from(content).toString('base64'),
  })
}

describe('project logo image validation', () => {
  it('accepts a static SVG with an internal gradient', () => {
    expect(
      decodeSvg(
        '<svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="a"><stop stop-color="red"/></linearGradient></defs><rect width="8" height="8" fill="url(#a)"/></svg>'
      )
    ).toMatchObject({ fileName: 'logo.svg' })
  })

  it.each([
    '<script/>',
    '<foreignObject/>',
    '<path onload="void 0"/>',
    '<use href="https://example.com/image.svg#symbol"/>',
  ])('rejects unsupported SVG content %s', (contents) => {
    expect(
      decodeSvg(`<svg xmlns="http://www.w3.org/2000/svg">${contents}</svg>`)
    ).toHaveProperty('error')
  })

  it('accepts WebP', () => {
    expect(
      decodeProjectLogo({
        contentType: 'image/webp',
        base64: 'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA',
      })
    ).toMatchObject({ fileName: 'logo.webp' })
  })
})
