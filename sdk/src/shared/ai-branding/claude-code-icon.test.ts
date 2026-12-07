import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const brandingDir = join(__dirname, '../../../../src/ai/branding')

describe('Claude Code harness icon', () => {
  it('maps harnesses/claude-code to claude-color and keeps the Claude starburst artwork', () => {
    const slugOverrides = JSON.parse(
      readFileSync(join(brandingDir, 'scripts/slug-overrides.json'), 'utf8')
    ) as { overrides?: Record<string, { lobe?: string | null }> }
    expect(slugOverrides.overrides?.['harnesses/claude-code']?.lobe).toBe(
      'claude-color'
    )

    const sources = JSON.parse(
      readFileSync(join(brandingDir, 'assets/sources.json'), 'utf8')
    ) as Record<string, { sourceUrl?: string }>
    expect(sources['harnesses/claude-code']?.sourceUrl).toMatch(
      /\/icons\/claude-color\.svg$/
    )

    const svg = readFileSync(
      join(brandingDir, 'assets/harnesses/claude-code.svg'),
      'utf8'
    )
    expect(svg).toContain('fill="#D97757"')
    expect(svg).not.toContain('M20.998 10.949H24')
  })
})
