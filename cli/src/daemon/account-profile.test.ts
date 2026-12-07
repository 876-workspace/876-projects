import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  maskEmail,
  readAccountProfile,
  readLatestCodexRolloutPlan,
} from './account-profile.js'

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

  it('reads Claude plan from organizationType and rateLimitTier and ignores unknown values', async () => {
    home = await mkdtemp(join(tmpdir(), 'account-profile-'))
    const claude = join(home, '.claude')
    await mkdir(claude)
    await writeFile(
      join(claude, '.claude.json'),
      JSON.stringify({
        oauthAccount: {
          emailAddress: 'reader@example.com',
          organizationType: 'claude_pro',
          organizationRateLimitTier: 'default_claude_ai',
        },
      })
    )
    expect(await readAccountProfile('claude', claude)).toEqual({
      email: 'reader@example.com',
      planLabel: 'pro',
    })
    expect(
      await readAccountProfile('claude', claude, { includeEmail: false })
    ).toEqual({
      planLabel: 'pro',
    })

    await writeFile(
      join(claude, '.claude.json'),
      JSON.stringify({
        oauthAccount: {
          emailAddress: 'reader@example.com',
          organizationType: 'claude_max',
          organizationRateLimitTier: 'default_claude_max_20x',
        },
      })
    )
    expect(await readAccountProfile('claude', claude)).toEqual({
      email: 'reader@example.com',
      planLabel: 'ultra',
    })

    await writeFile(
      join(claude, '.claude.json'),
      JSON.stringify({
        oauthAccount: {
          emailAddress: 'reader@example.com',
          organizationType: 'unknown_secret_plan',
        },
      })
    )
    expect(await readAccountProfile('claude', claude)).toEqual({
      email: 'reader@example.com',
    })

    await writeFile(
      join(home, 'google_accounts.json'),
      JSON.stringify({ active: 'reader@example.com' })
    )
    expect(await readAccountProfile('agy', home)).toEqual({
      email: 'reader@example.com',
    })
    expect(
      await readAccountProfile('agy', home, { includeEmail: false })
    ).toEqual({})
    expect(await readAccountProfile('codex', home)).toEqual({})
  })

  it('reads Codex plan from session rollouts without touching auth.json', async () => {
    home = await mkdtemp(join(tmpdir(), 'account-profile-codex-'))
    const codexDir = join(home, '.codex')
    const sessionsDir = join(codexDir, 'sessions', '2026', '12', '07')
    await mkdir(sessionsDir, { recursive: true })
    await writeFile(join(codexDir, 'auth.json'), '{not json')
    await writeFile(
      join(sessionsDir, 'rollout-1.jsonl'),
      JSON.stringify({
        type: 'event_msg',
        timestamp: '2026-12-07T10:00:00.000Z',
        payload: {
          type: 'token_count',
          rate_limits: { plan_type: 'plus' },
        },
      }) + '\n'
    )
    expect(await readLatestCodexRolloutPlan(codexDir)).toBe('plus')
  })
})
