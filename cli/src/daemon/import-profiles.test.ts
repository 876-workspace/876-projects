import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { readAccountsConfig, writeAccountsConfig } from './accounts.js'
import { importProfiles } from './import-profiles.js'

it('imports settings without replacing existing values, creates unmatched instances and is idempotent', async () => {
  const homeDir = await mkdtemp(join(tmpdir(), '876-profile-import-'))
  const env = {
    homeDir,
    pathDirs: [],
    platform: 'linux' as const,
    pathSeparator: ':',
  }
  try {
    await mkdir(join(homeDir, '.876'), { recursive: true })
    await writeAccountsConfig(homeDir, {
      accounts: {},
      instances: {
        agy2: {
          id: 'agy2',
          harness: 'agy',
          accountKey: 'agy2',
          env: { HOME: '/existing' },
          rootSandbox: false,
        },
      },
    })
    await writeFile(
      join(homeDir, '.876', 'profiles.json'),
      JSON.stringify({
        profiles: {
          first: {
            harness: 'agy',
            account: 'agy2',
            model: 'gemini',
            effort: 'high',
            env: { HOME: '/other', EXTRA: 'value' },
            rootSandbox: true,
            args: ['--foo'],
          },
          second: { harness: 'codex', model: 'gpt-test', minMemoryMb: 123 },
        },
      })
    )
    const preview = await importProfiles(env, true)
    expect(preview).toEqual([
      'first -> agy2: model=gemini effort=high',
      'second -> second (created): model=gpt-test effort=(none)',
    ])
    expect((await readAccountsConfig(homeDir)).instances.second).toBeUndefined()
    await importProfiles(env)
    const config = await readAccountsConfig(homeDir)
    expect(config.instances.agy2).toMatchObject({
      env: { HOME: '/existing', EXTRA: 'value' },
      rootSandbox: false,
      args: ['--foo'],
    })
    expect(config.instances.second).toEqual({
      id: 'second',
      harness: 'codex',
      accountKey: 'second',
      minMemoryMb: 123,
    })
    expect(
      await readFile(join(homeDir, '.876', 'profiles.json.migrated'), 'utf8')
    ).toContain('gpt-test')
    expect(await importProfiles(env)).toEqual(['No profiles to import.'])
  } finally {
    await rm(homeDir, { recursive: true, force: true })
  }
})
