import { describe, expect, it } from 'vitest'
import core from './core-source.json'
import bootstrap from './generated-bootstrap.json'
import { guidanceBodyDigest } from './digest'

describe('Delivery lifecycle guidance', () => {
  it('keeps the generated Core and digest aligned', () => {
    expect(bootstrap.coreVersion).toBe(core.version)
    expect(bootstrap.coreFile).toBe(
      `<!-- 876-projects:contract version=${core.version} digest=${guidanceBodyDigest(core.coreMarkdown)} -->\n${core.coreMarkdown}`
    )
  })
})
