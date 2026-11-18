import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runCli, type CliOutput } from '../cli.js'
import type { HostEnvironment } from '../env.js'
import { readProfilesConfig } from './profiles.js'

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

  it('validates model at eight76 profiles add and accepts documented Claude aliases', async () => {
    const badOut = collector()
    const badCode = await runCli(
      [
        'profiles',
        'add',
        'bad-claude',
        '--harness',
        'claude',
        '--model',
        'nonexistent-model',
      ],
      env,
      badOut
    )
    expect(badCode).toBe(1)
    expect(badOut.lines.join('\n')).toContain(
      'claude has no model "nonexistent-model". Valid models:'
    )
    expect(
      (await readProfilesConfig(env)).profiles['bad-claude']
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

  it('validates agy models against the harness model listing during eight76 profiles add', async () => {
    const bin = join(tempHome, 'bin')
    await mkdir(bin, { recursive: true })
    await writeFile(
      join(bin, 'agy'),
      '#!/bin/sh\necho "gemini-3.8-flash-high\tFlash"\n',
      { mode: 0o755 }
    )
    const agyEnv: HostEnvironment = { ...env, pathDirs: [bin, '/usr/bin'] }

    const badOut = collector()
    const badCode = await runCli(
      ['profiles', 'add', 'bad-agy', '--harness', 'agy', '--model', 'bogus'],
      agyEnv,
      badOut
    )
    expect(badCode).toBe(1)
    expect(badOut.lines.join('\n')).toContain(
      'agy has no model "bogus". Valid models: gemini-3.8-flash-high.'
    )
    expect(
      (await readProfilesConfig(agyEnv)).profiles['bad-agy']
    ).toBeUndefined()
  })
})
