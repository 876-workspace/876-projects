import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { maskEmail, readAccountProfile } from './account-profile.js'

describe('account profile', () => {
  let home = ''
  afterEach(async () => {
    if (home) await rm(home, { recursive: true, force: true })
  })

  it('masks addresses and rejects malformed values', () => {
    expect(maskEmail('reader@example.com')).toBe('re…@example.com')
    expect(maskEmail('a@example.com')).toBe('a…@example.com')
    expect(maskEmail('invalid')).toBeUndefined()
  })

  it('reads only supported metadata files', async () => {
    home = await mkdtemp(join(tmpdir(), 'account-profile-'))
    const claude = join(home, '.claude')
    await mkdir(claude)
    await writeFile(
      join(claude, '.claude.json'),
      JSON.stringify({
        oauthAccount: {
          emailAddress: 'reader@example.com',
          subscriptionType: 'Max',
        },
      })
    )
    expect(await readAccountProfile('claude', claude)).toEqual({
      email: 'reader@example.com',
      planLabel: 'Max',
    })
    await writeFile(
      join(home, 'google_accounts.json'),
      JSON.stringify({ active: 'reader@example.com' })
    )
    expect(await readAccountProfile('agy', home)).toEqual({
      email: 'reader@example.com',
    })
    expect(await readAccountProfile('codex', home)).toEqual({})
  })
})
