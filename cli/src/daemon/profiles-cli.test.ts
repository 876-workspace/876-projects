import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runCli, type CliOutput } from '../cli.js'
import type { HostEnvironment } from '../env.js'
import { checkLocalProfileBeforeLaunch } from './preflight.js'
import { readProfilesConfig, writeProfilesConfig, type LaunchProfileEntry } from './profiles.js'

function collector(): CliOutput & { lines: string[] } {
  const lines: string[] = []
  return {
    lines,
    log: (message: string) => lines.push(message),
  }
}

describe('eight76 profiles CLI', () => {
  let tempHome: string
  let env: HostEnvironment

  beforeEach(async () => {
    vi.stubEnv('PATH', '/usr/bin')
    tempHome = await mkdtemp(join(tmpdir(), '876-profiles-cli-'))
    env = {
      homeDir: tempHome,
      pathDirs: ['/usr/bin'],
      platform: 'linux',
      pathSeparator: ':',
    }
  })

  afterEach(async () => {
    vi.unstubAllEnvs()
    await rm(tempHome, { recursive: true, force: true })
  })

  it('handles eight76 profiles list when no profiles exist', async () => {
    const out = collector()
    const code = await runCli(['profiles', 'list'], env, out)
    expect(code).toBe(0)
    expect(out.lines.join('\n')).toContain(
      'No launch profiles configured in ~/.876/profiles.json'
    )
  })

  it('handles eight76 profiles add, list, and json output', async () => {
    const addOut = collector()
    const addCode = await runCli(
      [
        'profiles',
        'add',
        'fast',
        '--harness',
        'agy',
        '--model',
        'gemini-3.8-flash-high',
        '--effort',
        'high',
        '--access',
        'standard',
        '--env',
        'CUSTOM_VAR=hello',
      ],
      env,
      addOut
    )
    expect(addCode).toBe(0)
    expect(addOut.lines.join('\n')).toContain('Profile "fast" added.')

    // Check file state
    const config = await readProfilesConfig(env)
    expect(config.profiles.fast).toBeDefined()
    expect(config.profiles.fast?.harness).toBe('agy')
    expect(config.profiles.fast?.model).toBe('gemini-3.8-flash-high')
    expect(config.profiles.fast?.effort).toBe('high')
    expect(config.profiles.fast?.access).toBe('standard')
    expect(config.profiles.fast?.env?.CUSTOM_VAR).toBe('hello')

    // List formatted
    const listOut = collector()
    const listCode = await runCli(['profiles', 'list'], env, listOut)
    expect(listCode).toBe(0)
    const listText = listOut.lines.join('\n')
    expect(listText).toContain('Profile: fast')
    expect(listText).toContain('Harness: agy')
    expect(listText).toContain('Model: gemini-3.8-flash-high')
    expect(listText).toContain('Effort: high')
    expect(listText).toContain('Access: standard')
    expect(listText).toContain('Env: CUSTOM_VAR=hello')

    // List JSON
    const jsonOut = collector()
    const jsonCode = await runCli(['profiles', 'list', '--json'], env, jsonOut)
    expect(jsonCode).toBe(0)
    const parsed = JSON.parse(jsonOut.lines.join('\n'))
    expect(parsed.profiles.fast.model).toBe('gemini-3.8-flash-high')
  })

  it('warns when adding a profile with secret-looking env values', async () => {
    const out = collector()
    const code = await runCli(
      [
        'profiles',
        'add',
        'secret-profile',
        '--harness',
        'agy',
        '--model',
        'gemini-3.8-flash-high',
        '--env',
        'API_SECRET_KEY=sk-proj-supersecrettokenvalue1234567890',
      ],
      env,
      out
    )
    expect(code).toBe(0)
    const text = out.lines.join('\n')
    expect(text).toContain(
      'Warning: env value for "API_SECRET_KEY" looks like a secret'
    )
    expect(text).toContain('Profile "secret-profile" added.')
  })

  it('removes a profile and errors on non-existent profile', async () => {
    // Add first
    await runCli(
      [
        'profiles',
        'add',
        'temp-profile',
        '--harness',
        'agy',
        '--model',
        'gemini-3.8-flash-high',
      ],
      env,
      collector()
    )

    // Remove it
    const removeOut = collector()
    const code = await runCli(
      ['profiles', 'remove', 'temp-profile'],
      env,
      removeOut
    )
    expect(code).toBe(0)
    expect(removeOut.lines.join('\n')).toContain(
      'Profile "temp-profile" removed.'
    )

    // Remove again -> errors
    const removeAgainOut = collector()
    const againCode = await runCli(
      ['profiles', 'remove', 'temp-profile'],
      env,
      removeAgainOut
    )
    expect(againCode).toBe(1)
    expect(removeAgainOut.lines.join('\n')).toContain(
      'No profile named "temp-profile" found.'
    )
  })

  it.each([
    ['claude', 'CLAUDE_CONFIG_DIR', '.claude', '.claude-account2'],
    ['agy', 'HOME', '.gemini', 'agy2-home'],
    ['codex', 'CODEX_HOME', '.codex', '.codex-account2'],
  ] as const)('requires %s profiles to pin %s for multiple accounts', async (harness, variable, first, second) => {
    await mkdir(join(tempHome, first))
    await mkdir(join(tempHome, second))
    const profile: LaunchProfileEntry = { harness, model: 'test-model', account: harness }
    await writeProfilesConfig(env, { profiles: { unpinned: profile } })
    vi.stubEnv(variable, join(tempHome, first))
    const out = collector()
    expect(await runCli(['profiles', 'check', 'unpinned', '--json'], env, out)).toBe(1)
    expect(JSON.parse(out.lines.join('\n'))).toMatchObject({
      code: 'account-config-required', details: { harness, variable },
    })
    const launch = (entry: LaunchProfileEntry) => checkLocalProfileBeforeLaunch({
      env, target: { profile: 'unpinned' }, profiles: { unpinned: entry },
      checkBinary: false, checkAuth: false,
    })
    await expect(launch(profile)).resolves.toMatchObject({ ok: false, code: 'account-config-required' })
    await expect(launch({ ...profile, env: { [variable]: join(tempHome, second) } })).resolves.toMatchObject({ ok: true })
  })

  it('handles eight76 profiles check for existing profile', async () => {
    // Add a profile that references a missing workspace or fake harness
    await runCli(
      [
        'profiles',
        'add',
        'checked-profile',
        '--harness',
        'agy',
        '--model',
        'gemini-3.8-flash-high',
        '--access',
        'trusted', // will fail access check for agy
      ],
      env,
      collector()
    )

    const checkOut = collector()
    const code = await runCli(
      ['profiles', 'check', 'checked-profile'],
      env,
      checkOut
    )
    expect(code).toBe(1)
    const text = checkOut.lines.join('\n')
    expect(text).toContain('FAILED [access-unsupported]')

    // Non-existent profile check
    const missingOut = collector()
    const missingCode = await runCli(
      ['profiles', 'check', 'nonexistent'],
      env,
      missingOut
    )
    expect(missingCode).toBe(1)
    expect(missingOut.lines.join('\n')).toContain(
      'No launch profile named "nonexistent" on this machine.'
    )
  })

  it('warns on unknown model at eight76 profiles add, accepts documented Claude aliases, and refuses flag-like models', async () => {
    const unknownOut = collector()
    const unknownCode = await runCli(
      [
        'profiles',
        'add',
        'new-claude',
        '--harness',
        'claude',
        '--model',
        'claude-next-gen-9',
      ],
      env,
      unknownOut
    )
    expect(unknownCode).toBe(0)
    expect(unknownOut.lines.join('\n')).toContain(
      'model "claude-next-gen-9" is not in the known models for claude'
    )
    expect(unknownOut.lines.join('\n')).toContain('Profile "new-claude" added.')
    expect(
      (await readProfilesConfig(env)).profiles['new-claude']?.model
    ).toBe('claude-next-gen-9')

    const flagOut = collector()
    const flagCode = await runCli(
      [
        'profiles',
        'add',
        'flag-claude',
        '--harness',
        'claude',
        '--model',
        '-p',
      ],
      env,
      flagOut
    )
    expect(flagCode).toBe(1)
    expect(
      (await readProfilesConfig(env)).profiles['flag-claude']
    ).toBeUndefined()

    for (const alias of ['sonnet', 'opus', 'haiku']) {
      const okOut = collector()
      const okCode = await runCli(
        [
          'profiles',
          'add',
          `claude-${alias}`,
          '--harness',
          'claude',
          '--model',
          alias,
        ],
        env,
        okOut
      )
      expect(okCode).toBe(0)
      expect(
        (await readProfilesConfig(env)).profiles[`claude-${alias}`]?.model
      ).toBe(alias)
    }
  })

  it('discovers agy models during eight76 profiles add and warns instead of failing on unknown models', async () => {
    const bin = join(tempHome, 'bin')
    await mkdir(bin, { recursive: true })
    await writeFile(
      join(bin, 'agy'),
      '#!/bin/sh\necho "gemini-3.8-flash-high\tFlash"\n',
      { mode: 0o755 }
    )
    const agyEnv: HostEnvironment = { ...env, pathDirs: [bin, '/usr/bin'] }

    const warnOut = collector()
    const warnCode = await runCli(
      ['profiles', 'add', 'new-agy', '--harness', 'agy', '--model', 'gemini-5-ultra'],
      agyEnv,
      warnOut
    )
    expect(warnCode).toBe(0)
    expect(warnOut.lines.join('\n')).toContain(
      'model "gemini-5-ultra" is not in the known models for agy (known: gemini-3.8-flash-high); launching anyway.'
    )
    expect(
      (await readProfilesConfig(agyEnv)).profiles['new-agy']?.model
    ).toBe('gemini-5-ultra')
  })

  it('persists --auth-check on eight76 profiles add, displays it in list, and documents it in help', async () => {
    const helpOut = collector()
    const helpCode = await runCli(['profiles', '--help'], env, helpOut)
    expect(helpCode).toBe(0)
    expect(helpOut.lines.join('\n')).toContain('--auth-check <cmd>')

    const addOut = collector()
    const addCode = await runCli(
      [
        'profiles',
        'add',
        'codex-sol',
        '--harness',
        'codex',
        '--model',
        'gpt-6.2-sol',
        '--account',
        'codex-sol',
        '--auth-check',
        'codex login status',
      ],
      env,
      addOut
    )
    expect(addCode).toBe(0)
    expect(addOut.lines.join('\n')).toContain('Profile "codex-sol" added.')

    const config = await readProfilesConfig(env)
    expect(config.profiles['codex-sol']?.authCheck).toEqual([
      'codex',
      'login',
      'status',
    ])

    const listOut = collector()
    const listCode = await runCli(['profiles', 'list'], env, listOut)
    expect(listCode).toBe(0)
    expect(listOut.lines.join('\n')).toContain('Auth Check: codex login status')
  })

  it('warns on eight76 profiles add when a Claude or Codex profile has standard access, and stays quiet for trusted or agy', async () => {
    const claudeStd = collector()
    expect(
      await runCli(
        [
          'profiles',
          'add',
          'claude-std',
          '--harness',
          'claude',
          '--model',
          'sonnet',
          '--access',
          'standard',
        ],
        env,
        claudeStd
      )
    ).toBe(0)
    expect(claudeStd.lines.join('\n')).toMatch(/warning:.*standard access/i)

    const codexDefault = collector()
    expect(
      await runCli(
        [
          'profiles',
          'add',
          'codex-default',
          '--harness',
          'codex',
          '--model',
          'gpt-5.4',
        ],
        env,
        codexDefault
      )
    ).toBe(0)
    expect(codexDefault.lines.join('\n')).toMatch(/warning:.*standard access/i)

    const claudeTrusted = collector()
    expect(
      await runCli(
        [
          'profiles',
          'add',
          'claude-trusted',
          '--harness',
          'claude',
          '--model',
          'sonnet',
          '--access',
          'trusted',
        ],
        env,
        claudeTrusted
      )
    ).toBe(0)
    expect(claudeTrusted.lines.join('\n')).not.toMatch(/standard access/i)

    const agyStd = collector()
    expect(
      await runCli(
        [
          'profiles',
          'add',
          'agy-std',
          '--harness',
          'agy',
          '--model',
          'gemini-3.8-flash-high',
          '--access',
          'standard',
        ],
        env,
        agyStd
      )
    ).toBe(0)
    expect(agyStd.lines.join('\n')).not.toMatch(/standard access/i)
  })

  it('warns in profiles add and profiles check when HOME overrides the account without --account', async () => {
    const addOut = collector()
    expect(
      await runCli(
        [
          'profiles',
          'add',
          'agy2-sonnet',
          '--harness',
          'agy',
          '--model',
          'claude-sonnet-5-5-medium',
          '--env',
          `HOME=${join(tempHome, 'agy2-home')}`,
        ],
        env,
        addOut
      )
    ).toBe(0)
    expect(addOut.lines.join('\n')).toMatch(
      /Warning: profile overrides HOME without setting account \(inferred "agy2"\)/
    )

    const checkOut = collector()
    await runCli(['profiles', 'check', 'agy2-sonnet'], env, checkOut)
    expect(checkOut.lines.join('\n')).toMatch(
      /Warning: profile overrides HOME without setting account \(inferred "agy2"\)/
    )
  })
})
