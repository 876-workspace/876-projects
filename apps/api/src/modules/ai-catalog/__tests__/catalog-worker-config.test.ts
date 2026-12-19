import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('Worker redirect error compatibility', () => {
  it.each([
    ['API Worker', '../../../../wrangler.jsonc'],
    ['web Worker', '../../../../../../wrangler.jsonc'],
  ])('enables redirect rejection in the %s', (_name, path) => {
    const config = readFileSync(new URL(path, import.meta.url), 'utf8')
    const flags = config.match(/"compatibility_flags"\s*:\s*(\[[^\]]*\])/)
    expect(flags?.[1]).toContain('"fetch_redirect_error"')
  })
})
