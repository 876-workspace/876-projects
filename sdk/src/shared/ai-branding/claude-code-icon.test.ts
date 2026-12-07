import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { AI_BRAND_MANIFEST } from './manifest'

const brandingDir = join(__dirname, '../../../../src/ai/branding')

describe('Claude Code harness icon and Claude model icon', () => {
  it('maps harnesses/claude-code to claudecode-color and keeps the Claude Code pixel creature mark', () => {
    const slugOverrides = JSON.parse(
      readFileSync(join(brandingDir, 'scripts/slug-overrides.json'), 'utf8')
    ) as { overrides?: Record<string, { lobe?: string | null }> }
    expect(slugOverrides.overrides?.['harnesses/claude-code']?.lobe).toBe(
      'claudecode-color'
    )

    const sources = JSON.parse(
      readFileSync(join(brandingDir, 'assets/sources.json'), 'utf8')
    ) as Record<string, { sourceUrl?: string; monochrome?: boolean }>
    expect(sources['harnesses/claude-code']?.sourceUrl).toMatch(
      /\/icons\/claudecode-color\.svg$/
    )
    expect(sources['harnesses/claude-code']?.monochrome).toBe(false)

    expect(AI_BRAND_MANIFEST['harnesses/claude-code']?.sourceUrl).toMatch(
      /\/icons\/claudecode-color\.svg$/
    )
    expect(AI_BRAND_MANIFEST['harnesses/claude-code']?.monochrome).toBe(false)

    const svg = readFileSync(
      join(brandingDir, 'assets/harnesses/claude-code.svg'),
      'utf8'
    )
    expect(svg).toContain('<title>Claude Code</title>')
    expect(svg).toContain('fill="#D97757"')
    expect(svg).toContain('M20.998 10.949H24')
  })

  it('keeps models/claude mapped to claude-color with the Claude starburst artwork', () => {
    const sources = JSON.parse(
      readFileSync(join(brandingDir, 'assets/sources.json'), 'utf8')
    ) as Record<string, { sourceUrl?: string; monochrome?: boolean }>
    expect(sources['models/claude']?.sourceUrl).toMatch(
      /\/icons\/claude-color\.svg$/
    )
    expect(sources['models/claude']?.monochrome).toBe(false)

    expect(AI_BRAND_MANIFEST['models/claude']?.sourceUrl).toMatch(
      /\/icons\/claude-color\.svg$/
    )
    expect(AI_BRAND_MANIFEST['models/claude']?.monochrome).toBe(false)

    const svg = readFileSync(
      join(brandingDir, 'assets/models/claude.svg'),
      'utf8'
    )
    expect(svg).toContain('<title>Claude</title>')
    expect(svg).toContain('fill="#D97757"')
    expect(svg).not.toContain('M20.998 10.949H24')
  })
})
