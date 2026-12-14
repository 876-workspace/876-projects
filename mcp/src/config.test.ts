import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

import {
  ConfigError,
  DEFAULT_PROJECTS_API_URL,
  MISSING_USER_NOTE,
  missingUserNote,
  resolveConfig,
  validateConfig,
} from './config.js'
import { serviceCredential } from './service-credential.js'

describe('config', () => {
  it('starts a delegated worker with only its scoped token and no platform secret', () => {
    const config = validateConfig({
      PROJECTS_ORGANIZATION_ID: 'org_test',
      PROJECTS_DELEGATION_TOKEN: 'pjdt_test-token',
    })
    expect(config.secretKey).toBe('')
    expect(config.delegationToken).toBe('pjdt_test-token')
  })
  it('defaults PROJECTS_API_URL to the local API', () => {
    const config = validateConfig({
      API_876_SECRET_KEY: '876_sk_test_secret',
      PROJECTS_ORGANIZATION_ID: 'org_test',
    })

    expect(config.apiUrl).toBe(DEFAULT_PROJECTS_API_URL)
    expect(config.apiUrl).toBe('http://localhost:4030')
  })

  it('accepts the legacy Projects internal key as the service key alias', () => {
    const config = validateConfig({
      API_876_SECRET_KEY: '   ',
      PROJECTS_INTERNAL_KEY: '876_sk_legacy_internal',
      PROJECTS_ORGANIZATION_ID: 'org_test',
    })

    expect(config.secretKey).toBe('876_sk_legacy_internal')
  })

  it('defaults PROJECTS_API_URL when the variable is present but blank', () => {
    const config = validateConfig({
      PROJECTS_API_URL: '   ',
      API_876_SECRET_KEY: '876_sk_test_secret',
      PROJECTS_ORGANIZATION_ID: 'org_test',
    })

    expect(config.apiUrl).toBe(DEFAULT_PROJECTS_API_URL)
  })

  it('uses the configured PROJECTS_API_URL when set', () => {
    const config = validateConfig({
      PROJECTS_API_URL: ' https://api.example.test ',
      API_876_SECRET_KEY: '876_sk_test_secret',
      PROJECTS_ORGANIZATION_ID: 'org_test',
    })

    expect(config.apiUrl).toBe('https://api.example.test')
  })

  it.each([undefined, 'http://localhost:4030', 'https://api.example.test'])(
    'accepts a standalone operator key with API URL %s',
    (apiUrl) => {
      const env = {
        LOCAL_SERVICE_KEY: 'a'.repeat(64),
        PROJECTS_ORGANIZATION_ID: 'org_local',
      }
      expect(
        validateConfig({ ...env, PROJECTS_API_URL: apiUrl })
      ).toMatchObject({
        apiUrl: apiUrl ?? DEFAULT_PROJECTS_API_URL,
        secretKey: env.LOCAL_SERVICE_KEY,
        organizationId: 'org_local',
      })
    }
  )

  it('rejects an API URL containing credentials', () => {
    expect(() =>
      validateConfig({
        PROJECTS_API_URL: 'https://user:password@api.example.test',
        LOCAL_SERVICE_KEY: 'a'.repeat(64),
        PROJECTS_ORGANIZATION_ID: 'org_local',
      })
    ).toThrow(/without credentials/)
  })

  it('a missing API_876_SECRET_KEY fails validation', () => {
    expect(() =>
      validateConfig({
        PROJECTS_API_URL: 'http://localhost:4030',
        PROJECTS_ORGANIZATION_ID: 'org_test',
      })
    ).toThrow(ConfigError)

    try {
      validateConfig({
        PROJECTS_API_URL: 'http://localhost:4030',
        PROJECTS_ORGANIZATION_ID: 'org_test',
      })
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError)
      if (error instanceof ConfigError) {
        expect(error.variable).toBe('API_876_SECRET_KEY')
        expect(error.message).toContain('API_876_SECRET_KEY')
      }
    }
  })

  it('a missing PROJECTS_ORGANIZATION_ID fails validation', () => {
    expect(() =>
      validateConfig({
        PROJECTS_API_URL: 'http://localhost:4030',
        API_876_SECRET_KEY: '876_sk_test_secret',
      })
    ).toThrow(ConfigError)

    try {
      validateConfig({
        PROJECTS_API_URL: 'http://localhost:4030',
        API_876_SECRET_KEY: '876_sk_test_secret',
      })
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError)
      if (error instanceof ConfigError) {
        expect(error.variable).toBe('PROJECTS_ORGANIZATION_ID')
        expect(error.message).toContain('PROJECTS_ORGANIZATION_ID')
      }
    }
  })

  it('a secret without the 876_sk_ platform-key shape fails validation', () => {
    expect(() =>
      validateConfig({
        API_876_SECRET_KEY: '876_projects_internal_not_a_service_key',
        PROJECTS_ORGANIZATION_ID: 'org_test',
      })
    ).toThrow(ConfigError)

    try {
      validateConfig({
        PROJECTS_INTERNAL_KEY: '876_projects_internal_not_a_service_key',
        PROJECTS_ORGANIZATION_ID: 'org_test',
      })
      expect.unreachable('legacy alias with a non-service-key value must fail')
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError)
      if (error instanceof ConfigError) {
        expect(error.variable).toBe('API_876_SECRET_KEY')
        expect(error.message).toContain('876_sk_')
      }
    }
  })

  it('an absent PROJECTS_DEFAULT_USER_ID is accepted', () => {
    const config = validateConfig({
      PROJECTS_API_URL: 'http://localhost:4030',
      API_876_SECRET_KEY: '876_sk_test_secret',
      PROJECTS_ORGANIZATION_ID: 'org_test',
    })
    expect(config.apiUrl).toBe('http://localhost:4030')
    expect(config.secretKey).toBe('876_sk_test_secret')
    expect(config.organizationId).toBe('org_test')
    expect(config.defaultUserId).toBeUndefined()
  })

  it('a present PROJECTS_DEFAULT_USER_ID is trimmed and returned', () => {
    const config = validateConfig({
      PROJECTS_API_URL: 'http://localhost:4030',
      API_876_SECRET_KEY: '876_sk_test_secret',
      PROJECTS_ORGANIZATION_ID: 'org_test',
      PROJECTS_DEFAULT_USER_ID: '  usr_123  ',
    })
    expect(config.defaultUserId).toBe('usr_123')
  })
})

describe('missing user note', () => {
  const base = {
    API_876_SECRET_KEY: '876_sk_test_secret',
    PROJECTS_ORGANIZATION_ID: 'org_test',
  }
  it('names the fix when a platform key has no user', () => {
    const note = missingUserNote(validateConfig(base))
    expect(note).toBe(MISSING_USER_NOTE)
    expect(note).toContain('PROJECTS_DEFAULT_USER_ID')
    expect(note).toContain('eight76 login --user')
  })
  it('stays quiet when a user, delegation token or standalone key is set', () => {
    expect(
      missingUserNote(
        validateConfig({ ...base, PROJECTS_DEFAULT_USER_ID: 'user_1' })
      )
    ).toBeUndefined()
    expect(
      missingUserNote(
        validateConfig({
          PROJECTS_ORGANIZATION_ID: 'org_test',
          PROJECTS_DELEGATION_TOKEN: 'pjdt_x',
        })
      )
    ).toBeUndefined()
    expect(
      missingUserNote(
        validateConfig({
          PROJECTS_ORGANIZATION_ID: 'org_test',
          LOCAL_SERVICE_KEY: 'a'.repeat(64),
        })
      )
    ).toBeUndefined()
  })
})

describe('credentials file', () => {
  const dirs: string[] = []
  const makeTempDir = () => {
    const dir = mkdtempSync(join(tmpdir(), 'projects-mcp-credentials-'))
    dirs.push(dir)
    return dir
  }
  afterEach(() => {
    for (const dir of dirs.splice(0))
      rmSync(dir, { recursive: true, force: true })
  })

  const write = (home: string, body: unknown) => {
    mkdirSync(join(home, '.config', '876'), { recursive: true })
    writeFileSync(
      join(home, '.config', '876', 'credentials.json'),
      JSON.stringify(body)
    )
  }
  it.each(['a'.repeat(64), '876_sk_file'])(
    'binds a saved service key to its API URL (%s)',
    async (apiKey) => {
      const home = makeTempDir()
      const projectsApiUrl = 'http://127.0.0.1:4030'
      write(home, { apiKey, projectsApiUrl, organizationId: 'org_local' })
      await expect(resolveConfig({}, home)).resolves.toMatchObject({
        apiUrl: projectsApiUrl,
        organizationId: 'org_local',
        secretKey: apiKey,
      })
      await expect(
        resolveConfig({ PROJECTS_API_URL: 'https://other.example' }, home)
      ).rejects.toThrow(/differs from the saved login/)
    }
  )
  it('rejects a stale organization unless the launcher supplies its own credential', async () => {
    const home = makeTempDir()
    write(home, {
      apiKey: '876_sk_saved', projectsApiUrl: 'https://projects.example',
      organizationId: 'org_current',
    })
    await expect(resolveConfig({
      PROJECTS_ORGANIZATION_ID: ' org_stale ', PROJECTS_INTERNAL_KEY: '876_sk_inherited',
    }, home)).rejects.toThrow(/PROJECTS_ORGANIZATION_ID differs from the saved login/)
    await expect(resolveConfig({ PROJECTS_ORGANIZATION_ID: ' org_current ' }, home))
      .resolves.toMatchObject({ organizationId: 'org_current' })
    await expect(resolveConfig({
      PROJECTS_ORGANIZATION_ID: 'org_other', API_876_SECRET_KEY: '876_sk_launcher',
    }, home)).resolves.toMatchObject({ organizationId: 'org_other', secretKey: '876_sk_launcher' })
  })

  it('uses the configured API URL for an older login without a saved URL', async () => {
    const home = makeTempDir()
    const apiKey = 'a'.repeat(64)
    write(home, { apiKey, organizationId: 'org_local' })
    await expect(
      resolveConfig({ PROJECTS_API_URL: ' https://api.example.test ' }, home)
    ).resolves.toMatchObject({
      apiUrl: 'https://api.example.test',
      organizationId: 'org_local',
      secretKey: apiKey,
    })
  })
  it('uses saved login credentials despite a stale mcp/.env and inherited internal key', async () => {
    const home = makeTempDir()
    const repo = makeTempDir()
    write(home, {
      apiKey: '876_sk_file',
      apiUrl: 'https://api.example',
      projectsApiUrl: 'https://projects.example',
      organizationId: 'org_file',
      userId: 'usr_file',
    })
    const mcpDir = join(repo, 'mcp')
    mkdirSync(join(mcpDir, 'dist'), { recursive: true })
    writeFileSync(
      join(mcpDir, '.env'),
      [
        'API_URL=https://old.example',
        'PROJECTS_API_URL=https://old.example',
        'API_876_SECRET_KEY=876_sk_old',
        'PROJECTS_ORGANIZATION_ID=org_old',
      ].join('\n')
    )
    writeFileSync(
      join(mcpDir, 'dist', 'index.js'),
      'console.log(JSON.stringify(process.env))'
    )
    const wrapper = fileURLToPath(
      new URL('../../scripts/agent-tools/876-projects-mcp', import.meta.url)
    )
    const launchEnv = JSON.parse(
      execFileSync('bash', [wrapper], {
        encoding: 'utf8',
        env: {
          PATH: process.env.PATH,
          PROJECTS_REPO_DIR: repo,
          PROJECTS_INTERNAL_KEY: '876_sk_stale_shell',
        },
      })
    )
    expect(launchEnv).not.toHaveProperty('API_URL')
    const config = await resolveConfig(launchEnv, home)
    expect(config.secretKey).toBe('876_sk_file')
    expect(config.organizationId).toBe('org_file')
    expect(config.apiUrl).toBe('https://projects.example')
    expect(config.defaultUserId).toBe('usr_file')
  })

  it('uses apiUrl from older credentials that have no projectsApiUrl', async () => {
    const home = makeTempDir()
    write(home, {
      apiKey: '876_sk_file',
      organizationId: 'org_file',
      apiUrl: 'https://projects.example',
    })
    const config = await resolveConfig(
      { API_876_SECRET_KEY: '', PROJECTS_INTERNAL_KEY: '' },
      home
    )
    expect(config.secretKey).toBe('876_sk_file')
    expect(config.organizationId).toBe('org_file')
    expect(config.apiUrl).toBe('https://projects.example')
  })
  it('lets explicit launcher variables win over the file', async () => {
    const home = makeTempDir()
    write(home, { apiKey: '876_sk_file', organizationId: 'org_file' })
    const config = await resolveConfig(
      {
        API_876_SECRET_KEY: '876_sk_env',
        PROJECTS_API_URL: 'https://launcher.example',
        PROJECTS_ORGANIZATION_ID: 'org_env',
      },
      home
    )
    expect(config.secretKey).toBe('876_sk_env')
    expect(config.apiUrl).toBe('https://launcher.example')
    expect(config.organizationId).toBe('org_env')
  })
  it('uses launcher delegation in preference to saved and inherited platform credentials', async () => {
    const home = makeTempDir()
    write(home, { apiKey: '876_sk_file', organizationId: 'org_file' })
    const config = await resolveConfig(
      {
        PROJECTS_DELEGATION_TOKEN: 'pjdt_x',
        PROJECTS_API_URL: 'https://worker.example',
        PROJECTS_ORGANIZATION_ID: 'org_worker',
        API_876_SECRET_KEY: 'ignored-invalid-key',
        PROJECTS_INTERNAL_KEY: 'ignored-legacy-key',
      },
      home
    )
    expect(config.secretKey).toBe('')
    expect(config.apiUrl).toBe('https://worker.example')
    expect(config.organizationId).toBe('org_worker')
    await expect(
      serviceCredential(config).headersFor('projects')
    ).resolves.toEqual({
      data: { authorization: 'Bearer pjdt_x' },
      error: null,
    })
  })
  it('uses the active connect session despite a preserved login and inherited internal key', async () => {
    const home = makeTempDir()
    write(home, {
      version: 2,
      active: 'connect',
      apiKey: '876_sk_old',
      organizationId: 'org_old',
      apiUrl: 'https://old.example',
      connect: {
        origin: 'https://web.example',
        projectsApiUrl: 'https://projects.example',
        organizationId: 'org_connected',
        userId: 'usr_connected',
        tokens: {
          accessToken: 'oauth_access',
          expiresAt: Math.floor(Date.now() / 1000) + 900,
        },
      },
    })
    const inherited = { PROJECTS_INTERNAL_KEY: '876_sk_stale_shell' }
    const config = await resolveConfig(inherited, home)
    expect(config).toMatchObject({
      apiUrl: 'https://projects.example',
      organizationId: 'org_connected',
      defaultUserId: 'usr_connected',
      secretKey: '',
    })
    await expect(
      serviceCredential(config).headersFor('projects')
    ).resolves.toEqual({
      data: { 'x-876-service-token': 'oauth_access' },
      error: null,
    })
    await expect(
      resolveConfig(
        { ...inherited, PROJECTS_API_URL: 'https://other.example' },
        home
      )
    ).rejects.toThrow('differs from the saved connect session')
  })

  it('uses the inherited internal key only when credentials.json is absent', async () => {
    const home = makeTempDir()
    const env = {
      PROJECTS_INTERNAL_KEY: '876_sk_legacy_internal',
      PROJECTS_ORGANIZATION_ID: 'org_env',
    }
    await expect(resolveConfig(env, home)).resolves.toMatchObject({
      secretKey: env.PROJECTS_INTERNAL_KEY,
    })

    write(home, {})
    await expect(resolveConfig(env, home)).rejects.toThrow(
      'Missing Projects credentials'
    )

    writeFileSync(join(home, '.config', '876', 'credentials.json'), '{nope')
    await expect(resolveConfig(env, home)).rejects.toThrow(
      'Missing Projects credentials'
    )
  })

  it('uses explicit launcher credentials when the file is missing or malformed', async () => {
    const home = makeTempDir()
    const env = {
      API_876_SECRET_KEY: '876_sk_env',
      PROJECTS_ORGANIZATION_ID: 'org_env',
    }
    await expect(resolveConfig(env, home)).resolves.toEqual(validateConfig(env))
    mkdirSync(join(home, '.config', '876'), { recursive: true })
    writeFileSync(join(home, '.config', '876', 'credentials.json'), '{nope')
    await expect(resolveConfig(env, home)).resolves.toEqual(validateConfig(env))
  })
})
