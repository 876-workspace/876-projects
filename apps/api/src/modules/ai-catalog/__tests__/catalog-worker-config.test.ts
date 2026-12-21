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

describe('API Worker catalog sync schedule', () => {
  it('has an hourly cron trigger for the scheduled handler', () => {
    const config = readFileSync(
      new URL('../../../../wrangler.jsonc', import.meta.url),
      'utf8'
    )
    const triggers = config.match(
      /"triggers"\s*:\s*\{\s*"crons"\s*:\s*(\[[^\]]*\])/
    )
    expect(JSON.parse(triggers![1]!)).toEqual(['0 * * * *'])
  })
})
