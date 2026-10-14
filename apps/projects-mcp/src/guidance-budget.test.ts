import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import core from '../../../packages/projects/src/guidance/core-source.json'
import {
  GUIDANCE_CORE_VERSION,
  GUIDANCE_SERVER_INSTRUCTIONS,
} from './guidance-instructions'
import { systemGuidanceSeed } from '@876/projects/guidance'
import { guidanceBodyDigest } from '@876/projects/guidance/digest'

const root = resolve(import.meta.dirname, '../../..')
const words = (value: string) => value.trim().split(/\s+/).length
describe('protected guidance budgets and shadow rollout', () => {
  it('keeps the generated Core and bundled server invariant within their budgets', () => {
    expect(words(core.coreMarkdown)).toBeGreaterThanOrEqual(500)
    expect(words(core.coreMarkdown)).toBeLessThanOrEqual(700)
    expect(words(GUIDANCE_SERVER_INSTRUCTIONS)).toBeGreaterThanOrEqual(150)
    expect(words(GUIDANCE_SERVER_INSTRUCTIONS)).toBeLessThanOrEqual(250)
    expect(GUIDANCE_SERVER_INSTRUCTIONS).toBe(core.serverInstructions)
    expect(GUIDANCE_CORE_VERSION).toBe(core.version)
    expect(
      readFileSync(resolve(root, '.agents/rules/876-projects.md'), 'utf8')
    ).toBe(
      `<!-- 876-projects:contract version=${core.version} digest=${guidanceBodyDigest(core.coreMarkdown)} -->\n${core.coreMarkdown}`
    )
    expect(
      systemGuidanceSeed.find((g) => g.artifact.slug === 'projects-core')!
        .revision.bodyMarkdown
    ).toBe(core.coreMarkdown)
  })
  it('retains the complete monolithic operating guide during shadow validation', () => {
    expect(
      readFileSync(resolve(root, '.agents/rules/876-projects-mcp.md'), 'utf8')
    ).toContain('<!-- detailed-guide -->')
    for (const file of ['AGENTS.md', 'CLAUDE.md'])
      expect(readFileSync(resolve(root, file), 'utf8')).toContain(
        '876-projects-mcp.md'
      )
  })
})
