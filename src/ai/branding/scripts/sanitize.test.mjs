import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import { validateBrandSvg } from './sanitize.mjs'

const clean =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><title>Mark</title><path d="M0 0h24v24H0z"/></svg>'

describe('validateBrandSvg', () => {
  it('accepts a plain vector mark and normalizes the ending', () => {
    const result = validateBrandSvg(`  ${clean}  `)
    assert.equal(result.ok, true)
    assert.equal(result.svg, `${clean}\n`)
  })

  for (const [label, svg] of [
    ['script', clean.replace('</svg>', '<script>alert(1)</script></svg>')],
    ['foreignObject', clean.replace('</svg>', '<foreignObject/>')],
    ['image raster', clean.replace('</svg>', '<image href="#x"/>')],
    ['animate', clean.replace('</svg>', '<animate/>')],
    ['style', clean.replace('</svg>', '<style>.a{fill:red}</style></svg>')],
    ['event handler', clean.replace('<path', '<path onclick="alert(1)"')],
    [
      'external href',
      clean.replace('</svg>', '<a href="https://x.test">x</a></svg>'),
    ],
    ['javascript url', clean.replace('</svg>', '<a href="javascript:1"/>')],
    ['data url', clean.replace('</svg>', '<a href="data:,x"/>')],
    ['doctype', `<!DOCTYPE svg>${clean}`],
    ['missing xmlns', clean.replace(' xmlns="http://www.w3.org/2000/svg"', '')],
    ['unclosed root', clean.replace('</svg>', '')],
    ['empty', ''],
  ]) {
    it(`rejects ${label}`, () => {
      assert.equal(validateBrandSvg(svg).ok, false)
    })
  }

  it('rejects oversized documents', () => {
    const big = `<svg xmlns="http://www.w3.org/2000/svg">${'a'.repeat(200_000)}</svg>`
    assert.equal(validateBrandSvg(big).ok, false)
  })

  it('allows local fragment references', () => {
    const svg = clean.replace(
      '</svg>',
      '<defs><linearGradient id="g"/></defs><use href="#g"/></svg>'
    )
    assert.equal(validateBrandSvg(svg).ok, true)
  })
})
