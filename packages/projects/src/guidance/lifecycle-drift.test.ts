import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { deliveryLifecycleContract } from './seed'
import core from './core-source.json'
import bootstrap from './generated-bootstrap.json'
import { guidanceBodyDigest } from './digest'

describe('Delivery lifecycle guidance', () => {
  const root = resolve(import.meta.dirname, '../../../..')
  it.each([
    '.agents/rules/876-projects-mcp.md',
    '.agents/rules/876-projects.md',
    '.agents/compat/876-projects-legacy-presence.md',
    'docs/projects/mcp-agent-guide.md',
  ])('keeps %s aligned with the canonical lifecycle', (path) => {
    const text = readFileSync(resolve(root, path), 'utf8')
    expect(text).toContain(deliveryLifecycleContract)
    expect(text).not.toMatch(
      /(?:do not|never) (?:close or re-status|close or change an issue's status)/i
    )
    expect(text).not.toMatch(
      /then (?:immediately )?(?:mark that root Execution completed|complete that root|complete root)/
    )
  })
  it('keeps the generated Core and digest aligned', () => {
    expect(bootstrap.coreVersion).toBe(core.version)
    expect(bootstrap.coreFile).toBe(
      `<!-- 876-projects:contract version=${core.version} digest=${guidanceBodyDigest(core.coreMarkdown)} -->\n${core.coreMarkdown}`
    )
  })
})
