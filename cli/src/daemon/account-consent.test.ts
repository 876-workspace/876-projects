import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  readProviderAccountMetadata,
  syncAccountsToApi,
  writeAccountsConfig,
} from './accounts.js'
import {
  mergeDetectedPlans,
  readAccountState,
  readGrokIdentity,
  rememberGrokIdentity,
} from './account-state.js'

describe('account names consent and Codex reference', () => {
  let home: string
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), '876-consent-'))
    await mkdir(join(home, '.claude'), { recursive: true })
    await writeFile(
      join(home, '.claude', '.claude.json'),
      JSON.stringify({
        oauthAccount: {
          emailAddress: 'reader@example.com',
          organizationType: 'claude_max',
          organizationRateLimitTier: 'default_claude_max_5x',
        },
      })
    )
    await writeAccountsConfig(home, {
      accounts: {
        claude: {
          accountKey: 'claude',
          label: 'Claude',
          providerKey: 'anthropic',
          kind: 'subscription',
          providerAccountId: 'synth-claude',
        },
      },
      instances: {
        c1: {
          id: 'c1',
          harness: 'claude',
          accountKey: 'claude',
          configDir: '~/.claude',
          confidence: 'high',
        },
      },
    })
  })
  afterEach(async () => {
    await rm(home, { recursive: true, force: true })
  })

  const sync = async (flags: {
    readSignInFiles?: boolean
    showAccountNames?: boolean
    detectedPlans?: Record<
      string,
      {
        label: string
        source: 'claude-profile' | 'codex-rollout' | 'agy-quota'
      }
    >
  }) => {
    const upsertAccount = vi.fn(async (input) => ({ ...input }) as never)
    await syncAccountsToApi({
      homeDir: home,
      machineId: 'm1',
      salt: 'salt',
      upsertAccount,
      upsertInstance: vi.fn(async () => ({}) as never),
      ...flags,
    })
    return upsertAccount.mock.calls[0]![0] as Record<string, unknown>
  }

  it('sends no name while the name setting is off, while still sending detected plan', async () => {
    const sent = await sync({ readSignInFiles: true, showAccountNames: false })
    expect(sent).not.toHaveProperty('displayName')
    expect(sent.planLabel).toBe('max')
  })

  it('still sends normalized planLabel without sending displayName when readSignInFiles is off', async () => {
    const sent = await sync({ readSignInFiles: false, showAccountNames: true })
    expect(sent).not.toHaveProperty('displayName')
    expect(sent.planLabel).toBe('max')
  })

  it('lets a detected plan win over an owner-set planLabel, which is the fallback', async () => {
    await writeAccountsConfig(home, {
      accounts: {
        claude: {
          accountKey: 'claude',
          label: 'Claude',
          providerKey: 'anthropic',
          kind: 'subscription',
          providerAccountId: 'synth-claude',
          planLabel: 'ultra',
        },
      },
      instances: {
        c1: {
          id: 'c1',
          harness: 'claude',
          accountKey: 'claude',
          configDir: '~/.claude',
          confidence: 'high',
        },
      },
    })
    const sent = await sync({ readSignInFiles: false, showAccountNames: false })
    expect(sent.planLabel).toBe('max')

    const empty = join(home, 'empty-profile')
    await mkdir(empty, { recursive: true })
    await writeAccountsConfig(home, {
      accounts: {
        claude: {
          accountKey: 'claude',
          label: 'Claude',
          providerKey: 'anthropic',
          kind: 'subscription',
          providerAccountId: 'synth-claude',
          planLabel: 'ultra',
        },
      },
      instances: {
        c1: {
          id: 'c1',
          harness: 'claude',
          accountKey: 'claude',
          configDir: empty,
          confidence: 'high',
        },
      },
    })
    const fallback = await sync({
      readSignInFiles: false,
      showAccountNames: false,
    })
    expect(fallback.planLabel).toBe('ultra')
  })

  it('forwards persisted detected plans from usage collection for agy and codex accounts', async () => {
    await writeAccountsConfig(home, {
      accounts: {
        agy1: {
          accountKey: 'agy1',
          label: 'Antigravity 1',
          providerKey: 'google',
          kind: 'subscription',
          accountRef: 'ab'.repeat(32),
        },
      },
      instances: {
        a1: {
          id: 'a1',
          harness: 'agy',
          accountKey: 'agy1',
          configDir: '~/agy1-home/.gemini',
          confidence: 'high',
        },
      },
    })
    await mergeDetectedPlans(home, {
      ['ab'.repeat(32)]: { label: 'pro', source: 'agy-quota' },
    })
    const sent = await sync({ readSignInFiles: false, showAccountNames: false })
    expect(sent.planLabel).toBe('pro')
    expect(sent).not.toHaveProperty('displayName')
  })

  it('persists a Grok tier and drops a plan its source may not store', async () => {
    expect(
      await mergeDetectedPlans(home, {
        ref_grok: { label: 'SuperGrok', source: 'grok-billing' },
        ref_pass: { label: 'Token Pass', source: 'vercel-gateway' },
      })
    ).toBe(true)
    expect((await readAccountState(home)).detectedPlans).toEqual({
      ref_grok: { label: 'SuperGrok', source: 'grok-billing' },
    })
    await rememberGrokIdentity(
      home,
      join(home, '.grok'),
      'hidden@example.com',
      '9:1'
    )
    await rememberGrokIdentity(
      home,
      join(home, '.grok'),
      'principal-1',
      'not-a-stamp'
    )
    expect(await readGrokIdentity(home, join(home, '.grok'))).toBeNull()
    await rememberGrokIdentity(
      home,
      join(home, '.grok'),
      'principal-1',
      '12:1700000000000'
    )
    expect(await readGrokIdentity(home, join(home, '.grok'))).toEqual({
      id: 'principal-1',
      stamp: '12:1700000000000',
    })
    expect(JSON.stringify(await readAccountState(home))).not.toContain(
      'hidden@example.com'
    )
  })

  it('sends a masked name when both settings are on', async () => {
    const sent = await sync({ readSignInFiles: true, showAccountNames: true })
    expect(sent.displayName).toBe('re…@example.com')
    expect((await readAccountState(home)).namesSent).toBe(true)
  })

  it('clears names once after the setting turns off', async () => {
    await sync({ readSignInFiles: true, showAccountNames: true })
    const cleared = await sync({
      readSignInFiles: true,
      showAccountNames: false,
    })
    expect(cleared.displayName).toBeNull()
    expect((await readAccountState(home)).namesSent).toBe(false)
    const after = await sync({ readSignInFiles: true, showAccountNames: false })
    expect(after).not.toHaveProperty('displayName')
  })

  it('creates one Codex reference per directory and reads no file there', async () => {
    await mkdir(join(home, '.codex'), { recursive: true })
    // Unreadable on purpose: reading it would throw or change the result.
    await writeFile(join(home, '.codex', 'auth.json'), '{not json')
    const input = { harness: 'codex', configDir: '~/.codex', homeDir: home }
    const first = await readProviderAccountMetadata(input)
    const second = await readProviderAccountMetadata(input)
    expect(first).toMatchObject({ confidence: 'high' })
    expect(first.providerAccountId).toMatch(/^codexref_[0-9a-f]{16}$/)
    expect(first.hashIdentity).toBe(first.providerAccountId)
    expect(second).toEqual(first)
    expect(await readFile(join(home, '.codex', 'auth.json'), 'utf8')).toBe(
      '{not json'
    )
    const other = await readProviderAccountMetadata({
      ...input,
      configDir: '~/.codex2',
    })
    expect(other.providerAccountId).not.toBe(first.providerAccountId)
  })
})
