import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  computeAccountRef,
  computeInstallAccountRef,
  computeLinkedAccountRef,
} from '@876/projects/agent-daemon'
import type { HostEnvironment } from '../env.js'
import { readAccountsConfig, resolveRouteAccount, writeAccountsConfig } from './accounts.js'
import { commandAccounts, type AccountsOutput } from './accounts-command.js'
import { UsageLedger } from './usage-ledger.js'
import type { UsageStepDeps } from './usage-preflight.js'

function collector(): AccountsOutput & { lines: string[] } {
  const lines: string[] = []
  return {
    lines,
    log: (message: string) => {
      lines.push(message)
    },
  }
}

async function seedOwnerAccountsFixture(home: string, salt = 'tenant-salt-fixture') {
  await mkdir(join(home, '.876'), { recursive: true })
  await writeFile(
    join(home, '.876', 'machine-credential.json'),
    JSON.stringify({
      machineId: 'hz1',
      credential: 'cred-hz1-synthetic',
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
}

describe('eight76 accounts CLI commands', () => {
  let home: string
  let env: HostEnvironment

  beforeEach(async () => {
    vi.clearAllMocks()
    home = await mkdtemp(join(tmpdir(), '876-accounts-cli-'))
    env = {
      homeDir: home,
      pathDirs: ['/usr/bin'],
      platform: 'linux',
      pathSeparator: ':',
    }
  })

  afterEach(async () => {
    await rm(home, { recursive: true, force: true })
  })

  it('links agy installations across machines only after confirmation', async () => {
    const linkId = 'c60508cf-2030-4b1f-b961-2a83c848a12f'
    const salt = 'tenant-salt'
    const getRef = (host: HostEnvironment, agyHome: string, machineId: string) =>
      resolveRouteAccount(host, { harness: 'agy', model: 'gemini', env: { HOME: agyHome } }, { salt, machineId, readOnly: true })
    const otherHome = join(home, 'machine2')
    const destinations = [
      { host: env, agyHome: join(home, 'agy2-home'), machineId: 'machine1' },
      { host: { ...env, homeDir: otherHome }, agyHome: join(otherHome, 'agy3-home'), machineId: 'machine2' },
    ]
    const unlinked = []
    for (const { host, agyHome, machineId } of destinations) {
      const configDir = join(agyHome, '.gemini')
      await mkdir(configDir, { recursive: true })
      await writeFile(join(configDir, 'settings.json'), JSON.stringify({ id: 'shared-installation-id' }))
      unlinked.push((await getRef(host, agyHome, machineId)).accountRef)
      const args = ['map', 'local-install', '--harness', 'agy', '--account', 'owned-login', '--config-dir', configDir, '--link-id', linkId]
      expect(await commandAccounts(host, collector(), args)).toBe(2)
      expect((await readAccountsConfig(host.homeDir)).accounts).toEqual({})
      expect(await commandAccounts(host, collector(), [...args, '--confirm-same-login'])).toBe(0)
      expect((await getRef(host, agyHome, machineId)).accountRef).toBe(
        computeLinkedAccountRef({ providerKey: 'google', salt, linkId })
      )
    }
    expect(new Set(unlinked).size).toBe(2)
  })

  it('joins two machines installs with accounts link and the printed link ID', async () => {
    const salt = 'tenant-salt'
    const otherHome = join(home, 'machine2')
    let linkId: string | undefined
    const refs: string[] = []
    for (const [index, homeDir] of [home, otherHome].entries()) {
      const host = { ...env, homeDir }
      await mkdir(join(homeDir, '.876'), { recursive: true })
      await writeFile(
        join(homeDir, '.876', 'machine-credential.json'),
        JSON.stringify({ machineId: `m${index}`, credential: 'c', accountRefSalt: salt })
      )
      await mkdir(join(homeDir, '.gemini'), { recursive: true })
      const out = collector()
      expect(
        await commandAccounts(
          host,
          collector(),
          ['add', 'agy', '--provider', 'google'],
          { resolveProjectApi: async () => null }
        )
      ).toBe(0)
      expect(
        await commandAccounts(host, out, ['link', 'agy', ...(linkId ? ['--link', linkId] : [])], {
          resolveProjectApi: async () => null,
        })
      ).toBe(0)
      linkId ??= /^Link ID: (.+)$/.exec(out.lines[0]!)![1]
      expect(out.lines).toEqual([`Link ID: ${linkId}`])
      refs.push((await resolveRouteAccount(host, { harness: 'agy', model: 'gemini', account: 'agy' }, { readOnly: true })).accountRef)
    }
    const expected = computeLinkedAccountRef({ providerKey: 'google', salt, linkId: linkId! })
    expect(refs).toEqual([expected, expected])
    expect(await commandAccounts(env, collector(), ['link', 'agy', '--link', 'nope'])).toBe(2)
    expect(
      await commandAccounts(env, collector(), ['link', 'agy', '--link', 'c60508cf-2030-4b1f-b961-2a83c848a12f'])
    ).toBe(2)
    expect(await commandAccounts(env, collector(), ['link', 'missing'])).toBe(1)
  })

  it('disables and enables an account locally and on the server', async () => {
    await seedOwnerAccountsFixture(home)
    const upsert = vi.fn(async (_org: string, body: unknown) => ({ data: body, error: null }))
    const resolveProjectApi = (async () => ({
      organizationId: 'org_1',
      projects: { delivery: { accounts: { upsert } } },
    })) as never
    await commandAccounts(env, collector(), ['add', 'claude', '--provider', 'anthropic'], {
      resolveProjectApi: async () => null,
    })
    for (const [command, status] of [['disable', 'disabled'], ['enable', 'active']] as const) {
      expect(await commandAccounts(env, collector(), [command, 'claude'], { resolveProjectApi })).toBe(0)
      expect((await readAccountsConfig(home)).accounts.claude?.status).toBe(status)
      expect(upsert).toHaveBeenLastCalledWith('org_1', expect.objectContaining({ providerKey: 'anthropic', status }))
    }
    const offline = collector()
    expect(
      await commandAccounts(env, offline, ['disable', 'claude'], { resolveProjectApi: async () => null })
    ).toBe(1)
    expect(offline.lines).toEqual(['Account "claude" saved (status=disabled, synced=false).'])
    expect(await commandAccounts(env, collector(), ['disable', 'missing'], { resolveProjectApi })).toBe(1)
    expect(upsert).toHaveBeenCalledTimes(2)
  })

  it('adds, maps (including OpenRouter apiKeyEnv), lists, and syncs accounts cleanly', async () => {
    await mkdir(join(home, '.876'), { recursive: true })
    await writeFile(
      join(home, '.876', 'machine-credential.json'),
      JSON.stringify({
        machineId: 'hz1',
        credential: 'cred-hz1',
        accountRefSalt: 'tenant-salt-cli',
      })
    )

    const emptyOut = collector()
    expect(await commandAccounts(env, emptyOut, ['list'])).toBe(0)
    expect(emptyOut.lines.join('\n')).toContain('No accounts configured')

    const upsert = vi.fn(async (_org: string, body: unknown) => ({
      data: body,
      error: null,
    }))
    const upsertInstance = vi.fn(async (_org: string, body: unknown) => ({
      data: { id: 'inst_1', ...(body as Record<string, unknown>) },
      error: null,
    }))
    const resolveProjectApi = async () => ({
      organizationId: 'org_1',
      projects: {
        delivery: {
          accounts: { upsert, upsertInstance },
          usage: { recordLimits: vi.fn(async () => ({ data: {}, error: null })) },
        },
      },
    })

    const addOut = collector()
    expect(
      await commandAccounts(
        env,
        addOut,
        [
          'add',
          'claude2',
          '--provider',
          'anthropic',
          '--kind',
          'subscription',
          '--label',
          'Claude 2',
          '--provider-account-id',
          'synth-claude-2',
          '--visibility',
          'organization',
          '--plan',
          'Max 5x',
          '--json',
        ],
        { resolveProjectApi: resolveProjectApi as never }
      )
    ).toBe(0)

    const addPayload = JSON.parse(addOut.lines.join('\n'))
    const expectedClaudeRef = computeAccountRef({
      salt: 'tenant-salt-cli',
      providerKey: 'anthropic',
      identity: 'synth-claude-2',
    })
    expect(addPayload.accountRef).toBe(expectedClaudeRef)
    expect(upsert).toHaveBeenCalledTimes(1)

    const mapOut = collector()
    expect(
      await commandAccounts(
        env,
        mapOut,
        [
          'map',
          'or-default',
          '--harness',
          'openrouter',
          '--account',
          'openrouter',
          '--api-key-env',
          'OPENROUTER_API_KEY',
          '--t3-instance',
          't3_or_1',
          '--json',
        ],
        { resolveProjectApi: resolveProjectApi as never, now: () => 1763200000 }
      )
    ).toBe(0)
    const mapPayload = JSON.parse(mapOut.lines.join('\n'))
    expect(mapPayload.account.kind).toBe('api')
    expect(mapPayload.instance.apiKeyEnv).toBe('OPENROUTER_API_KEY')
    expect(mapPayload.instance.t3InstanceId).toBe('t3_or_1')
    expect(upsertInstance).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        machineId: 'hz1',
        harnessKey: 'openrouter',
        configLocation: 'env:OPENROUTER_API_KEY',
        t3InstanceId: 't3_or_1',
      })
    )

    const listJson = collector()
    expect(await commandAccounts(env, listJson, ['list', '--json'])).toBe(0)
    const listed = JSON.parse(listJson.lines.join('\n'))
    expect(listed.accounts).toHaveLength(2)

    const listText = collector()
    expect(await commandAccounts(env, listText, ['list'])).toBe(0)
    expect(listText.lines.join('\n')).toContain('Claude 2 (anthropic, subscription')
    expect(listText.lines.join('\n')).toContain('env=OPENROUTER_API_KEY t3=t3_or_1')
  })

  it.each([[['a'.repeat(12)]], [[]]])(
    'refuses --account-ref %j and saves nothing',
    async (value) => {
      const out = collector()
      expect(
        await commandAccounts(env, out, [
          'add',
          'claude4',
          '--provider',
          'anthropic',
          '--account-ref',
          ...value,
        ])
      ).toBe(1)
      expect(out.lines).toEqual([
        'accountRef must be the full 64-character reference.',
      ])
      expect((await readAccountsConfig(home)).accounts).toEqual({})
    }
  )

  it('prints full references in list and detect', async () => {
    await seedOwnerAccountsFixture(home)
    const expected = computeAccountRef({
      salt: 'tenant-salt-fixture',
      providerKey: 'anthropic',
      identity: 'synth-claude-1',
    })
    const detected = collector()
    await commandAccounts(env, detected, ['detect', '--apply'], {
      resolveProjectApi: async () => null,
    })
    expect(detected.lines.join('\n')).toContain(`ref=${expected}`)
    const listed = collector()
    await commandAccounts(env, listed, ['list'])
    expect(listed.lines.join('\n')).toContain(`ref=${expected}`)
  })

  it('sends the detected plan, not a saved label, when an account is disabled', async () => {
    await seedOwnerAccountsFixture(home)
    await writeFile(
      join(home, '.claude', '.claude.json'),
      JSON.stringify({
        oauthAccount: {
          accountUuid: 'synth-claude-1',
          organizationType: 'claude_pro',
        },
      })
    )
    await commandAccounts(env, collector(), [
      'add',
      'claude',
      '--provider',
      'anthropic',
      '--plan',
      'Free',
    ], { resolveProjectApi: async () => null })
    const upsert = vi.fn(async () => ({ data: {}, error: null }))
    await commandAccounts(env, collector(), ['disable', 'claude'], {
      resolveProjectApi: async () =>
        ({
          organizationId: 'org_1',
          projects: { delivery: { accounts: { upsert } } },
        }) as never,
    })
    const [, body] = upsert.mock.calls[0] as unknown as [
      string,
      { planLabel: string },
    ]
    expect(body.planLabel).toBe('pro')
  })

  it('rejects secret values in add/map/set-window and invalid numeric/state options', async () => {
    const secretAdd = collector()
    expect(
      await commandAccounts(env, secretAdd, [
        'add',
        'bad',
        '--provider',
        'openai',
        '--label',
        'sk-ant-api03-1234567890abcdef',
      ])
    ).toBe(1)
    expect(secretAdd.lines.join('\n')).toContain('Refusing secret-looking value')

    const badEnvAssign = collector()
    expect(
      await commandAccounts(env, badEnvAssign, [
        'map',
        'or1',
        '--harness',
        'openrouter',
        '--account',
        'openrouter',
        '--api-key-env',
        'OPENROUTER_API_KEY=sk-secret',
      ])
    ).toBe(1)
    expect(badEnvAssign.lines.join('\n')).toContain('Invalid env variable name')

    const badKind = collector()
    expect(
      await commandAccounts(env, badKind, [
        'add',
        'x',
        '--provider',
        'openai',
        '--kind',
        'bogus',
      ])
    ).toBe(2)

    const badUsed = collector()
    expect(
      await commandAccounts(env, badUsed, [
        'set-window',
        'agy2',
        '--harness',
        'agy',
        '--bucket',
        'claude',
        '--window',
        'weekly',
        '--used',
        'not-a-number',
      ])
    ).toBe(2)

    const badState = collector()
    expect(
      await commandAccounts(env, badState, [
        'set-window',
        'agy2',
        '--harness',
        'agy',
        '--bucket',
        'claude',
        '--window',
        'weekly',
        '--state',
        'broken',
      ])
    ).toBe(2)
  })

  it('fixture-driven eight76 accounts detect seeds all owner fixture accounts and persists with --apply', async () => {
    await seedOwnerAccountsFixture(home, 'tenant-salt-detect')

    const upsert = vi.fn(async (_org: string, body: unknown) => ({
      data: body,
      error: null,
    }))
    const upsertInstance = vi.fn(async (_org: string, body: unknown) => ({
      data: { id: 'inst_1', ...(body as Record<string, unknown>) },
      error: null,
    }))
    const resolveProjectApi = async () => ({
      organizationId: 'org_1',
      projects: {
        delivery: {
          accounts: { upsert, upsertInstance },
          usage: { recordLimits: vi.fn(async () => ({ data: {}, error: null })) },
        },
      },
    })

    // Dry detect with --salt override keeps machineId from credential for OpenCode install ref.
    const dryOut = collector()
    expect(
      await commandAccounts(env, dryOut, [
        'detect',
        '--salt',
        'custom-salt-1',
        '--json',
      ])
    ).toBe(0)
    const dryParsed = JSON.parse(dryOut.lines.join('\n'))
    expect(dryParsed.proposed.map((d: { id: string }) => d.id)).toEqual([
      'claude',
      'claude2',
      'codex',
      'agy',
      'agy2',
      'agy3',
      'opencode',
    ])
    const dryOpenCode = dryParsed.proposed.find(
      (d: { id: string }) => d.id === 'opencode'
    )
    expect(dryOpenCode.accountRef).toBe(
      computeInstallAccountRef({
        salt: 'custom-salt-1',
        providerKey: 'opencode',
        machineId: 'hz1',
        configLocation: '~/.local/share/opencode',
      })
    )

    // --apply persists ~/.876/accounts.json and syncs all 7 accounts + instances to API.
    const applyOut = collector()
    expect(
      await commandAccounts(
        env,
        applyOut,
        ['detect', '--apply', '--json'],
        { resolveProjectApi: resolveProjectApi as never, now: () => 1763200000 }
      )
    ).toBe(0)
    const saved = await readAccountsConfig(home)
    expect(Object.keys(saved.accounts).sort()).toEqual([
      'agy',
      'agy2',
      'agy3',
      'claude',
      'claude2',
      'codex',
      'opencode',
    ])
    expect(saved.accounts.opencode?.kind).toBe('install')
    const rawDisk = await readFile(join(home, '.876', 'accounts.json'), 'utf8')
    expect(rawDisk).not.toContain('cred-hz1-synthetic')
    expect(upsert).toHaveBeenCalledTimes(7)
    expect(upsertInstance).toHaveBeenCalledTimes(7)
  })

  it('lists the instance detected for an account that had none, at high confidence', async () => {
    const dir = join(home, '.claude-account3')
    await mkdir(join(home, '.876'), { recursive: true })
    await writeFile(
      join(home, '.876', 'machine-credential.json'),
      JSON.stringify({
        machineId: 'hz1',
        credential: 'cred-hz1',
        accountRefSalt: 'tenant-salt-list',
      })
    )
    await mkdir(dir, { recursive: true })
    await writeFile(
      join(dir, '.claude.json'),
      JSON.stringify({ oauthAccount: { accountUuid: 'uuid-claude3' } })
    )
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

    const out = collector()
    expect(await commandAccounts(env, out, ['list'])).toBe(0)
    const text = out.lines.join('\n')
    expect(text).toContain('claude3: claude3 (anthropic, subscription, active, confidence=high')
    expect(text).toContain(
      `instance claude3: harness=claude config=${dir}`
    )

    const saved = await readAccountsConfig(home)
    expect(saved.instances.claude3).toMatchObject({
      id: 'claude3',
      harness: 'claude',
      accountKey: 'claude3',
      configDir: dir,
      confidence: 'high',
    })
  })

  it('maps a detected instance when an account is added, without a separate map step', async () => {
    const dir = join(home, '.claude-account4')
    await mkdir(dir, { recursive: true })
    await writeFile(
      join(dir, '.claude.json'),
      JSON.stringify({ oauthAccount: { accountUuid: 'uuid-claude4' } })
    )

    const out = collector()
    expect(
      await commandAccounts(
        env,
        out,
        ['add', 'claude4', '--provider', 'anthropic', '--json'],
        { resolveProjectApi: (async () => null) as never }
      )
    ).toBe(0)
    expect(JSON.parse(out.lines.join('\n')).confidence).toBe('high')

    const saved = await readAccountsConfig(home)
    expect(saved.instances.claude4).toMatchObject({
      id: 'claude4',
      harness: 'claude',
      accountKey: 'claude4',
      configDir: dir,
      confidence: 'high',
    })
  })

  it('records manual quota windows via set-window onto the ledger using canonical accountRef', async () => {
    await seedOwnerAccountsFixture(home, 'tenant-salt-window')
    await commandAccounts(env, collector(), ['detect', '--apply'])

    const usage: UsageStepDeps = {
      host: env,
      now: 1763200000,
      ledger: new UsageLedger({ homeDir: home }),
      run: vi.fn(),
    }

    const out = collector()
    expect(
      await commandAccounts(
        env,
        out,
        [
          'set-window',
          'agy2',
          '--harness',
          'agy',
          '--bucket',
          'claude',
          '--window',
          'weekly',
          '--used',
          '100',
          '--limit',
          '100',
          '--unit',
          'percent',
          '--resets-in',
          '2h',
          '--observed-at',
          '1763200000',
          '--json',
        ],
        { usage }
      )
    ).toBe(0)

    const expectedRef = computeAccountRef({
      salt: 'tenant-salt-window',
      providerKey: 'google',
      identity: 'synth-agy-2',
    })
    const payload = JSON.parse(out.lines.join('\n'))
    expect(payload.accountRef).toBe(expectedRef)
    expect(payload.window).toMatchObject({
      harnessKey: 'agy',
      accountRef: expectedRef,
      bucket: 'claude',
      windowKind: 'weekly',
      used: 100,
      limit: 100,
      usedPercent: 100,
      state: 'exhausted',
      provenance: 'manual',
      confidence: 'high',
      resetsAt: 1763200000 + 7200,
    })
    const rows = await usage.ledger.read()
    expect(rows).toEqual([
      expect.objectContaining({
        accountRef: expectedRef,
        provenance: 'manual',
        state: 'exhausted',
        unit: 'percent',
        used: 100,
        limit: 100,
      }),
    ])
  })

  describe('mapping an install again', () => {
    const saved = {
      id: 'codex-deepseek',
      harness: 'codex',
      accountKey: 'deepseek',
      configDir: '~/.codex-deepseek',
      env: { CODEX_HOME: '~/.codex-deepseek', KEPT: 'yes' },
      envFile: '~/.876/deepseek.env',
      apiKeyEnv: 'AI_GATEWAY_API_KEY',
      usageSource: 'vercel-ai-gateway' as const,
      t3InstanceId: 't3-deepseek',
      access: 'trusted' as const,
      args: ['--search'],
      rootSandbox: true,
    }

    const seed = () =>
      writeAccountsConfig(home, {
        accounts: {
          deepseek: {
            accountKey: 'deepseek',
            label: 'deepseek',
            providerKey: 'deepseek',
            kind: 'api',
          },
        },
        instances: { [saved.id]: saved },
      })

    const map = async (
      extra: string[] = [],
      account = 'deepseek',
      harness = 'codex'
    ) => {
      const out = collector()
      const code = await commandAccounts(
        env,
        out,
        [
          'map',
          saved.id,
          '--harness',
          harness,
          '--account',
          account,
          ...extra,
        ],
        { isRoot: false, resolveProjectApi: async () => null }
      )
      const instance = (await readAccountsConfig(home)).instances[saved.id]
      return { code, instance, lines: out.lines.join('\n') }
    }

    it('keeps every setting the command was not asked to change', async () => {
      await seed()
      const { code, instance } = await map()
      expect(code).toBe(0)
      expect(instance).toEqual({ ...saved, confidence: expect.any(String) })
    })

    it('replaces the fields that were passed and merges env over the saved one', async () => {
      await seed()
      const { code, instance } = await map([
        '--config-dir',
        join(home, 'other-codex'),
        '--api-key-env',
        'OTHER_KEY',
        '--t3-instance',
        't3-other',
        '--env',
        'KEPT=changed',
        '--env',
        'ADDED=1',
      ])
      expect(code).toBe(0)
      expect(instance).toEqual({
        ...saved,
        configDir: join(home, 'other-codex'),
        apiKeyEnv: 'OTHER_KEY',
        t3InstanceId: 't3-other',
        env: { CODEX_HOME: '~/.codex-deepseek', KEPT: 'changed', ADDED: '1' },
        confidence: expect.any(String),
      })
    })

    it.each([
      ['account', 'other', 'codex'],
      ['harness', 'deepseek', 'opencode'],
    ])(
      'builds from the flags alone when the %s differs',
      async (_name, account, harness) => {
        await seed()
        const { code, instance } = await map([], account, harness)
        expect(code).toBe(0)
        expect(instance).toEqual({
          id: saved.id,
          harness,
          accountKey: account,
          confidence: expect.any(String),
        })
      }
    )

    it('drops rootSandbox with --no-root-sandbox', async () => {
      await seed()
      const { instance } = await map(['--no-root-sandbox'])
      expect(instance).not.toHaveProperty('rootSandbox')
      expect(instance?.envFile).toBe(saved.envFile)
    })

    it('stores --usage-source and --env-file', async () => {
      const { code, instance } = await map([
        '--provider',
        'deepseek',
        '--api-key-env',
        'AI_GATEWAY_API_KEY',
        '--usage-source',
        'vercel-ai-gateway',
        '--env-file',
        '~/.876/new.env',
      ])
      expect(code).toBe(0)
      expect(instance).toMatchObject({
        usageSource: 'vercel-ai-gateway',
        envFile: '~/.876/new.env',
      })
    })

    it('refuses another usage source and a secret-looking env file path, changing nothing', async () => {
      await seed()
      const unknown = await map(['--usage-source', 'openrouter'])
      expect(unknown.code).toBe(2)
      expect(unknown.lines).toContain('Expected: vercel-ai-gateway.')
      const secret = await map(['--env-file', 'sk-ant-api03-1234567890abcdef'])
      expect(secret.code).toBe(1)
      expect(secret.lines).toContain('Refusing secret-looking value')
      expect(secret.instance).toEqual(saved)
    })

    it('registers the 876 tools under the home directory for a saved ~ config dir', async () => {
      await mkdir(join(home, '.claude-account4'), { recursive: true })
      await writeAccountsConfig(home, {
        accounts: {
          claude4: {
            accountKey: 'claude4',
            label: 'claude4',
            providerKey: 'anthropic',
            kind: 'subscription',
          },
        },
        instances: {
          claude4: {
            id: 'claude4',
            harness: 'claude',
            accountKey: 'claude4',
            configDir: '~/.claude-account4',
          },
        },
      })
      const out = collector()
      expect(
        await commandAccounts(
          env,
          out,
          [
            'map',
            'claude4',
            '--harness',
            'claude',
            '--account',
            'claude4',
            '--json',
          ],
          { isRoot: false, resolveProjectApi: async () => null }
        )
      ).toBe(0)
      const result = JSON.parse(out.lines[0]!)
      expect(result.instance.configDir).toBe('~/.claude-account4')
      expect(result.mcp.note).toContain(
        join(home, '.claude-account4', '.claude.json')
      )
    })
  })
})
