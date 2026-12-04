import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  computeAccountRef,
  computeInstallAccountRef,
} from '@876/projects/agent-daemon'
import type { HostEnvironment } from '../env.js'
import {
  assertSafeEnvVarName,
  attachDetectedInstances,
  defaultProviderForHarness,
  detectAccounts,
  mapLocalInstance,
  readAccountsConfig,
  readProviderAccountMetadata,
  resolveAccountTargetRef,
  resolveProfileAccount,
  syncAccountsToApi,
  upsertLocalAccount,
  writeAccountsConfig,
} from './accounts.js'
import { writeProfilesConfig } from './profiles.js'

describe('accounts registry, salted refs, metadata readers, and API sync', () => {
  let home: string
  let host: HostEnvironment

  beforeEach(async () => {
    vi.clearAllMocks()
    home = await mkdtemp(join(tmpdir(), '876-accounts-test-'))
    host = {
      homeDir: home,
      platform: 'linux',
      pathDirs: ['/usr/bin'],
      pathSeparator: ':',
    }
  })

  afterEach(async () => {
    await rm(home, { recursive: true, force: true })
  })

  it('maps harness ids to canonical provider keys', () => {
    expect(defaultProviderForHarness('claude')).toBe('anthropic')
    expect(defaultProviderForHarness('claude-code')).toBe('anthropic')
    expect(defaultProviderForHarness('codex')).toBe('openai')
    expect(defaultProviderForHarness('agy')).toBe('google')
    expect(defaultProviderForHarness('opencode')).toBe('opencode')
    expect(defaultProviderForHarness('openrouter')).toBe('openrouter')
  })

  it('reads non-secret metadata from Codex, Claude, Google, and OpenCode without trusting token fields', async () => {
    await mkdir(join(home, '.codex'), { recursive: true })
    await writeFile(
      join(home, '.codex', 'auth.json'),
      JSON.stringify({
        OPENAI_API_KEY: 'sk-proj-synthetic-secret-should-be-ignored-1234',
        tokens: {
          account_id: 'org_codex_1',
          access_token:
            'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig_ignored',
        },
      })
    )
    expect(
      await readProviderAccountMetadata({
        harness: 'codex',
        configDir: '~/.codex',
        homeDir: home,
      })
    ).toEqual({
      providerKey: 'openai',
      kind: 'subscription',
      providerAccountId: expect.stringMatching(/^codexref_[0-9a-f]{16}$/),
      hashIdentity: expect.stringMatching(/^codexref_[0-9a-f]{16}$/),
      confidence: 'high',
    })

    // A Codex directory holding only a token/key still gets its own reference; the file is never read.
    await mkdir(join(home, '.codex-empty'), { recursive: true })
    await writeFile(
      join(home, '.codex-empty', 'auth.json'),
      JSON.stringify({
        OPENAI_API_KEY: 'sk-proj-synthetic-secret-only-9876543210',
      })
    )
    expect(
      await readProviderAccountMetadata({
        harness: 'codex',
        configDir: '~/.codex-empty',
        homeDir: home,
      })
    ).toEqual({
      providerKey: 'openai',
      kind: 'subscription',
      providerAccountId: expect.stringMatching(/^codexref_[0-9a-f]{16}$/),
      hashIdentity: expect.stringMatching(/^codexref_[0-9a-f]{16}$/),
      confidence: 'high',
    })

    // Claude reads .claude.json accountUuid and never falls back to .credentials.json.
    await mkdir(join(home, '.claude'), { recursive: true })
    await writeFile(
      join(home, '.claude', '.credentials.json'),
      JSON.stringify({
        claudeAiOauth: { accessToken: 'sk-ant-oat01-ignored-token' },
      })
    )
    expect(
      await readProviderAccountMetadata({
        harness: 'claude',
        configDir: '~/.claude',
        homeDir: home,
      })
    ).toEqual({
      providerKey: 'anthropic',
      kind: 'subscription',
      providerAccountId: null,
      hashIdentity: null,
      confidence: 'low',
    })

    await writeFile(
      join(home, '.claude', '.claude.json'),
      JSON.stringify({ oauthAccount: { accountUuid: 'claude-uuid-1' } })
    )
    expect(
      await readProviderAccountMetadata({
        harness: 'claude',
        configDir: '~/.claude',
        homeDir: home,
      })
    ).toEqual({
      providerKey: 'anthropic',
      kind: 'subscription',
      providerAccountId: 'claude-uuid-1',
      hashIdentity: 'claude-uuid-1',
      confidence: 'high',
    })

    // Antigravity/Google hashes active email when present without persisting raw email,
    // and reads opaque googleAccountId when present.
    await mkdir(join(home, '.gemini'), { recursive: true })
    await writeFile(
      join(home, '.gemini', 'google_accounts.json'),
      JSON.stringify({ active: 'synthetic.owner@example.test' })
    )
    expect(
      await readProviderAccountMetadata({
        harness: 'agy',
        configDir: '~/.gemini',
        homeDir: home,
      })
    ).toEqual({
      providerKey: 'google',
      kind: 'subscription',
      providerAccountId: null,
      hashIdentity: 'synthetic.owner@example.test',
      confidence: 'high',
    })

    await writeFile(
      join(home, '.gemini', 'google_accounts.json'),
      JSON.stringify({ googleAccountId: 'goog-opaque-42' })
    )
    expect(
      await readProviderAccountMetadata({
        harness: 'agy',
        configDir: '~/.gemini',
        homeDir: home,
      })
    ).toEqual({
      providerKey: 'google',
      kind: 'subscription',
      providerAccountId: 'goog-opaque-42',
      hashIdentity: 'goog-opaque-42',
      confidence: 'high',
    })

    // OpenCode is an install account.
    expect(
      await readProviderAccountMetadata({
        harness: 'opencode',
        configDir: '~/.local/share/opencode',
        homeDir: home,
      })
    ).toEqual({
      providerKey: 'opencode',
      kind: 'install',
      providerAccountId: null,
      hashIdentity: null,
      confidence: 'high',
    })
  })

  it('reads the agy sign-in from its CLI log, and none when no log records it', async () => {
    const logDir = join(home, '.gemini', 'antigravity-cli', 'log')
    await mkdir(logDir, { recursive: true })
    const read = () =>
      readProviderAccountMetadata({
        harness: 'agy',
        configDir: '~/.gemini',
        homeDir: home,
      })
    const signedIn = (email: string) =>
      `I1203 19:06:50.343448       1 server_oauth.go:221] applyAuthResult: email=${email}, authMethod=consumer, quotaProject=\n`

    await writeFile(
      join(logDir, 'cli-20261201_000000.log'),
      'I1201 00:00:00.000000 1 tool.go:1] output: applyAuthResult: email=forged@example.test, authMethod=consumer\n'
    )
    expect(await read()).toMatchObject({
      hashIdentity: null,
      confidence: 'low',
    })

    await writeFile(
      join(logDir, 'cli-20261202_000000.log'),
      signedIn('old@example.test')
    )
    await writeFile(
      join(logDir, 'cli-20261203_000000.log'),
      signedIn('synthetic.owner@example.test')
    )
    // A newer start that never signed in keeps the last recorded account.
    await writeFile(join(logDir, 'cli-20261204_000000.log'), 'starting\n')
    expect(await read()).toEqual({
      providerKey: 'google',
      kind: 'subscription',
      providerAccountId: null,
      hashIdentity: 'synthetic.owner@example.test',
      confidence: 'high',
    })

    // The identity gives every install the same reference, whatever confidence was stored.
    const account = {
      accountKey: 'agy',
      label: 'Antigravity',
      providerKey: 'google',
      kind: 'subscription' as const,
    }
    await mapLocalInstance(
      host,
      {
        id: 'agy',
        harness: 'agy',
        accountKey: 'agy',
        configDir: join(home, '.gemini'),
        confidence: 'low',
      },
      account
    )
    expect(
      await resolveProfileAccount(
        host,
        { harness: 'agy', model: 'gemini', account: 'agy' },
        { salt: 's', machineId: 'm1', readOnly: true }
      )
    ).toMatchObject({
      accountRef: computeAccountRef({
        salt: 's',
        providerKey: 'google',
        identity: 'synthetic.owner@example.test',
      }),
      confidence: 'high',
    })
    expect(
      await readFile(join(home, '.876', 'accounts.json'), 'utf8')
    ).not.toContain('@')
  })

  it('rejects secret values and allows safe env var names such as OPENROUTER_API_KEY', async () => {
    expect(() =>
      assertSafeEnvVarName('apiKeyEnv', 'OPENROUTER_API_KEY')
    ).not.toThrow()
    expect(() =>
      assertSafeEnvVarName('apiKeyEnv', 'OPENROUTER_API_KEY=sk-test')
    ).toThrow(/Invalid env variable name/)
    expect(() =>
      assertSafeEnvVarName('apiKeyEnv', 'sk-ant-api03-1234567890abcdef')
    ).toThrow(/Invalid env variable name/)

    await writeAccountsConfig(home, {
      accounts: {
        openrouter: {
          accountKey: 'openrouter',
          label: 'OpenRouter',
          providerKey: 'openrouter',
          kind: 'api',
        },
      },
      instances: {
        'or-default': {
          id: 'or-default',
          harness: 'openrouter',
          accountKey: 'openrouter',
          apiKeyEnv: 'OPENROUTER_API_KEY',
          confidence: 'low',
        },
      },
    })
    const fileStat = await stat(join(home, '.876', 'accounts.json'))
    expect(fileStat.mode & 0o777).toBe(0o600)
    expect(
      (await readAccountsConfig(home)).instances['or-default']?.apiKeyEnv
    ).toBe('OPENROUTER_API_KEY')

    await expect(
      upsertLocalAccount(host, {
        accountKey: 'bad',
        label: 'sk-ant-api03-secretvalue1234567890',
        providerKey: 'anthropic',
        kind: 'api',
      })
    ).rejects.toThrow(/Refusing secret-looking value/)

    await expect(
      mapLocalInstance(host, {
        id: 'bad-env',
        harness: 'claude',
        accountKey: 'openrouter',
        env: { ANTHROPIC_API_KEY: 'sk-ant-api03-secretvalue1234567890' },
        confidence: 'high',
      })
    ).rejects.toThrow(/Refusing secret-looking env configuration/)
  })

  it('produces one shared accountRef across two machines for the same subscription account, and distinct accountRefs per machine for OpenCode and unreadable fallbacks', async () => {
    const salt = 'tenant-salt-shared-001'
    const homeA = await mkdtemp(join(tmpdir(), '876-acct-a-'))
    const homeB = await mkdtemp(join(tmpdir(), '876-acct-b-'))
    try {
      for (const [dir, mId] of [
        [homeA, 'machine-a'],
        [homeB, 'machine-b'],
      ] as const) {
        await mkdir(join(dir, '.876'), { recursive: true })
        await writeFile(
          join(dir, '.876', 'machine-credential.json'),
          JSON.stringify({
            machineId: mId,
            credential: `cred-${mId}`,
            accountRefSalt: salt,
          })
        )
        await mkdir(join(dir, '.codex'), { recursive: true })
        await writeFile(
          join(dir, '.codex', 'auth.json'),
          JSON.stringify({ tokens: { account_id: 'shared-openai-acct' } })
        )
        await mkdir(join(dir, '.local', 'share', 'opencode'), {
          recursive: true,
        })
        await mkdir(join(dir, '.claude'), { recursive: true })
      }

      const detectedA = await detectAccounts({ ...host, homeDir: homeA })
      const detectedB = await detectAccounts({ ...host, homeDir: homeB })

      const codexA = detectedA.find((d) => d.harness === 'codex')!
      const codexB = detectedB.find((d) => d.harness === 'codex')!
      expect(codexA.confidence).toBe('high')
      // Each machine mints its own reference; `eight76 accounts link` joins them.
      expect(codexA.providerAccountId).toMatch(/^codexref_[0-9a-f]{16}$/)
      expect(codexA.accountRef).toBe(
        computeAccountRef({
          salt,
          providerKey: 'openai',
          identity: codexA.providerAccountId!,
        })
      )
      expect(codexA.accountRef).not.toBe(codexB.accountRef)

      const opencodeA = detectedA.find((d) => d.harness === 'opencode')!
      const opencodeB = detectedB.find((d) => d.harness === 'opencode')!
      expect(opencodeA.kind).toBe('install')
      expect(opencodeA.confidence).toBe('high')
      expect(opencodeA.accountRef).toBe(
        computeInstallAccountRef({
          salt,
          providerKey: 'opencode',
          machineId: 'machine-a',
          configLocation: '~/.local/share/opencode',
        })
      )
      expect(opencodeA.accountRef).not.toBe(opencodeB.accountRef)

      // Unreadable Claude dir falls back to low confidence + per-machine config path hash.
      const claudeA = detectedA.find((d) => d.harness === 'claude')!
      const claudeB = detectedB.find((d) => d.harness === 'claude')!
      expect(claudeA.confidence).toBe('low')
      expect(claudeA.accountRef).toBe(
        computeInstallAccountRef({
          salt,
          providerKey: 'anthropic',
          machineId: 'machine-a',
          configLocation: '~/.claude',
        })
      )
      expect(claudeA.accountRef).not.toBe(claudeB.accountRef)
    } finally {
      await rm(homeA, { recursive: true, force: true })
      await rm(homeB, { recursive: true, force: true })
    }
  })

  it('detects the standard multi-account fixture set (claude, claude2, codex, agy, agy2, agy3, opencode)', async () => {
    const salt = 'tenant-salt-owner-fixture'
    await mkdir(join(home, '.876'), { recursive: true })
    await writeFile(
      join(home, '.876', 'machine-credential.json'),
      JSON.stringify({
        machineId: 'hz1',
        credential: 'cred-hz1',
        accountRefSalt: salt,
      })
    )
    await mkdir(join(home, '.claude'), { recursive: true })
    await writeFile(
      join(home, '.claude', '.claude.json'),
      JSON.stringify({ oauthAccount: { accountUuid: 'synth-claude-1' } })
    )
    await mkdir(join(home, '.claude-account2'), { recursive: true })
    await writeFile(
      join(home, '.claude-account2', '.claude.json'),
      JSON.stringify({ oauthAccount: { accountUuid: 'synth-claude-2' } })
    )
    await mkdir(join(home, '.codex'), { recursive: true })
    await writeFile(
      join(home, '.codex', 'auth.json'),
      JSON.stringify({ tokens: { account_id: 'synth-codex-1' } })
    )
    await mkdir(join(home, '.gemini'), { recursive: true })
    await writeFile(
      join(home, '.gemini', 'google_accounts.json'),
      JSON.stringify({ googleAccountId: 'synth-agy-1' })
    )
    await mkdir(join(home, 'agy2-home', '.gemini'), { recursive: true })
    await writeFile(
      join(home, 'agy2-home', '.gemini', 'google_accounts.json'),
      JSON.stringify({ googleAccountId: 'synth-agy-2' })
    )
    await mkdir(join(home, 'agy3-home', '.gemini'), { recursive: true })
    await writeFile(
      join(home, 'agy3-home', '.gemini', 'google_accounts.json'),
      JSON.stringify({ googleAccountId: 'synth-agy-3' })
    )
    await mkdir(join(home, '.local', 'share', 'opencode'), { recursive: true })

    // Verify a salt override without machineId still reads machineId for opencode install ref.
    const detected = await detectAccounts(host, { salt: 'override-salt' })
    expect(detected.map((d) => d.id)).toEqual([
      'claude',
      'claude2',
      'codex',
      'agy',
      'agy2',
      'agy3',
      'opencode',
    ])
    const uniqueRefs = new Set(detected.map((d) => d.accountRef))
    expect(uniqueRefs.size).toBe(7)
    expect(
      detected.every(
        (d) => typeof d.accountRef === 'string' && d.accountRef.length === 64
      )
    ).toBe(true)
    expect(detected.find((d) => d.id === 'opencode')?.kind).toBe('install')
  })

  it('syncs configured accounts and instances to the API and resolves profiles to salted refs', async () => {
    const salt = 'tenant-salt-sync-1'
    await mkdir(join(home, '.876'), { recursive: true })
    await writeFile(
      join(home, '.876', 'machine-credential.json'),
      JSON.stringify({
        machineId: 'hz1',
        credential: 'cred-hz1',
        accountRefSalt: salt,
      })
    )
    await mkdir(join(home, '.claude-account2'), { recursive: true })
    await writeFile(
      join(home, '.claude-account2', '.claude.json'),
      JSON.stringify({ oauthAccount: { accountUuid: 'synth-claude-2' } })
    )
    await writeProfilesConfig(host, {
      profiles: {
        claude2: {
          harness: 'claude',
          account: 'claude2',
          model: 'claude-sonnet-5-5',
          env: { CLAUDE_CONFIG_DIR: join(home, '.claude-account2') },
        },
      },
    })
    await writeAccountsConfig(home, {
      accounts: {
        claude2: {
          accountKey: 'claude2',
          label: 'Claude 2',
          providerKey: 'anthropic',
          kind: 'subscription',
          providerAccountId: 'synth-claude-2',
        },
        openrouter: {
          accountKey: 'openrouter',
          label: 'OpenRouter Team',
          providerKey: 'openrouter',
          kind: 'api',
        },
      },
      instances: {
        'hz1-claude2': {
          id: 'hz1-claude2',
          harness: 'claude',
          accountKey: 'claude2',
          configDir: '~/.claude-account2',
          confidence: 'high',
        },
        'hz1-openrouter': {
          id: 'hz1-openrouter',
          harness: 'openrouter',
          accountKey: 'openrouter',
          apiKeyEnv: 'OPENROUTER_API_KEY',
          t3InstanceId: 't3_or_1',
          confidence: 'low',
        },
      },
    })

    const upsertAccount = vi.fn(async (input) => ({
      ...input,
      visibility: 'private' as const,
      status: 'active' as const,
      planId: null,
      planLabel: null,
      renew: null,
      renewsAt: null,
      notes: null,
      createdAt: 1000,
      updatedAt: 1000,
    }))
    const upsertInstance = vi.fn(async (input) => ({
      id: `inst_${input.harnessKey}`,
      ...input,
      lastSeenAt: input.lastSeenAt ?? 1000,
      createdAt: 1000,
      updatedAt: 1000,
    }))

    const summary = await syncAccountsToApi({
      homeDir: home,
      machineId: 'hz1',
      salt,
      now: 1763200000,
      upsertAccount,
      upsertInstance,
    })

    expect(summary).toEqual({ accounts: 2, instances: 2, skipped: 0 })
    // With both settings off and no names sent before, no name is sent at all.
    for (const [input] of upsertAccount.mock.calls)
      expect(input).not.toHaveProperty('displayName')
    const expectedClaudeRef = computeAccountRef({
      salt,
      providerKey: 'anthropic',
      identity: 'synth-claude-2',
    })
    expect(upsertAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        accountRef: expectedClaudeRef,
        providerKey: 'anthropic',
        label: 'Claude 2',
        kind: 'subscription',
      })
    )
    expect(upsertInstance).toHaveBeenCalledWith(
      expect.objectContaining({
        accountRef: expectedClaudeRef,
        machineId: 'hz1',
        harnessKey: 'claude',
        configLocation: '~/.claude-account2',
        lastSeenAt: 1763200000,
      })
    )
    expect(upsertInstance).toHaveBeenCalledWith(
      expect.objectContaining({
        machineId: 'hz1',
        harnessKey: 'openrouter',
        configLocation: 'env:OPENROUTER_API_KEY',
        t3InstanceId: 't3_or_1',
      })
    )

    const resolved = await resolveProfileAccount(host, {
      harness: 'claude',
      account: 'claude2',
      model: 'claude-sonnet-5-5',
      env: { CLAUDE_CONFIG_DIR: join(home, '.claude-account2') },
    })
    expect(resolved.accountRef).toBe(expectedClaudeRef)
    expect(resolved.label).toBe('claude2')
    expect(resolved.confidence).toBe('high')

    expect(await resolveAccountTargetRef(home, 'Claude 2')).toEqual({
      accountRef: expectedClaudeRef,
      label: 'Claude 2',
    })
  })

  it('resolves a profile without account from its HOME/config dir instead of collapsing to the default harness account', async () => {
    const agy2Home = join(home, 'agy2-home')
    await mkdir(join(agy2Home, '.gemini'), { recursive: true })

    // Even before accounts.json is written, HOME=/.../agy2-home resolves to agy2, never agy.
    const withoutConfig = await resolveProfileAccount(host, {
      harness: 'agy',
      model: 'claude-sonnet-5-5-medium',
      env: { HOME: agy2Home },
    })
    expect(withoutConfig.label).toBe('agy2')
    expect(withoutConfig.accountRef).toBe('agy2')

    // With accounts.json mapping agy and agy2, HOME=/.../agy2-home matches agy2 even without profile.account.
    await writeAccountsConfig(home, {
      accounts: {
        agy: {
          accountKey: 'agy',
          label: 'agy',
          providerKey: 'google',
          kind: 'subscription',
          accountRef: 'acct_agy1',
        },
        agy2: {
          accountKey: 'agy2',
          label: 'agy2',
          providerKey: 'google',
          kind: 'subscription',
          accountRef: 'acct_agy2',
        },
      },
      instances: {
        agy: {
          id: 'agy',
          harness: 'agy',
          accountKey: 'agy',
          configDir: join(home, '.gemini'),
        },
        agy2: {
          id: 'agy2',
          harness: 'agy',
          accountKey: 'agy2',
          configDir: join(agy2Home, '.gemini'),
        },
      },
    })

    const withConfig = await resolveProfileAccount(host, {
      harness: 'agy',
      model: 'claude-sonnet-5-5-medium',
      env: { HOME: agy2Home },
    })
    expect(withConfig.label).toBe('agy2')
    expect(withConfig.accountRef).toBe('acct_agy2')
  })

  it('registers a detected instance from a profile CLAUDE_CONFIG_DIR and keeps usage on its identity', async () => {
    const dir = join(home, 'claude-third')
    await mkdir(dir, { recursive: true })
    await writeFile(
      join(dir, '.claude.json'),
      JSON.stringify({ oauthAccount: { accountUuid: 'uuid-claude3' } })
    )
    await mkdir(join(home, '.876'), { recursive: true })
    await writeFile(
      join(home, '.876', 'machine-credential.json'),
      JSON.stringify({
        machineId: 'hz1',
        credential: 'cred-hz1',
        accountRefSalt: 'tenant-salt-claude3',
      })
    )
    await writeProfilesConfig(host, {
      profiles: {
        'claude3-sonnet-medium': {
          harness: 'claude',
          account: 'claude3',
          model: 'claude-sonnet-5-5',
          env: { CLAUDE_CONFIG_DIR: dir },
        },
      },
    })
    await writeAccountsConfig(home, {
      accounts: {
        claude3: {
          accountKey: 'claude3',
          label: 'claude3',
          providerKey: 'anthropic',
          kind: 'subscription',
        },
      },
      instances: {},
    })

    // Only the profile names this directory; it is not a ~/.claude-* entry.
    const config = await attachDetectedInstances(host)
    expect(config.instances.claude3).toEqual({
      id: 'claude3',
      harness: 'claude',
      accountKey: 'claude3',
      configDir: dir,
      confidence: 'high',
    })

    const resolved = await resolveProfileAccount(host, {
      harness: 'claude',
      account: 'claude3',
      model: 'claude-sonnet-5-5',
      env: { CLAUDE_CONFIG_DIR: dir },
    })
    expect(resolved.instance?.id).toBe('claude3')
    expect(resolved.confidence).toBe('high')
    expect(resolved.accountRef).toBe(
      computeAccountRef({
        salt: 'tenant-salt-claude3',
        providerKey: 'anthropic',
        identity: 'uuid-claude3',
      })
    )
  })

  it('leaves a mapped account alone and invents nothing for an unknown key', async () => {
    await mkdir(join(home, '.claude-account2'), { recursive: true })
    await writeFile(
      join(home, '.claude-account2', '.claude.json'),
      JSON.stringify({ oauthAccount: { accountUuid: 'uuid-claude2' } })
    )
    await writeAccountsConfig(home, {
      accounts: {
        claude2: {
          accountKey: 'claude2',
          label: 'claude2',
          providerKey: 'anthropic',
          kind: 'subscription',
        },
        orphan: {
          accountKey: 'orphan',
          label: 'orphan',
          providerKey: 'anthropic',
          kind: 'subscription',
        },
      },
      instances: {
        claude2: {
          id: 'claude2',
          harness: 'claude',
          accountKey: 'claude2',
          configDir: '~/.claude-account2',
          confidence: 'low',
        },
      },
    })

    const file = join(home, '.876', 'accounts.json')
    const before = await readFile(file, 'utf8')
    const config = await attachDetectedInstances(host)
    expect(config.instances.claude2?.confidence).toBe('low')
    expect(config.instances.orphan).toBeUndefined()
    expect(await readFile(file, 'utf8')).toBe(before)
  })
})
