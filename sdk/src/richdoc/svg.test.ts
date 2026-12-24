import { describe, expect, it } from 'vitest'

import { EXPORT_SVG_MAX_BYTES, findUnsafeExportSvg } from './svg.js'

describe('findUnsafeExportSvg', () => {

  it.each([
    ['<svg><script>alert(1)</script></svg>', 'svg script element'],
    [
      '<svg><foreignObject><p>x</p></foreignObject></svg>',
      'svg foreignObject element',
    ],
    ['<svg><circle onload="alert(1)"/></svg>', 'svg event handler attribute'],
    [
      '<svg><a href="javascript:alert(1)"><circle/></a></svg>',
      'svg javascript: URL',
    ],
    ['<svg><image href="data:text/html,<p>x</p>"/></svg>', 'svg html data URL'],
    ['<?xml version="1.0"?><svg/>', 'svg processing instruction'],
    ['<svg><!ENTITY x "y"><circle/></svg>', 'svg entity declaration'],
  ])('rejects %s', (svg, reason) => {
    expect(findUnsafeExportSvg(svg)).toContain(reason)
  })

  it('rejects oversized payloads', () => {
    expect(
      findUnsafeExportSvg(`<svg>${' '.repeat(EXPORT_SVG_MAX_BYTES)}</svg>`)
    ).toEqual(['svg exceeds the embed size budget'])
  })
})
