import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { guardHookTemplate } from './guard-templates'
import {
  inspectGuardInstall,
  installGuardHooks,
  mergeGuardHooks,
  resolveGuardInstallTarget,
} from './install'

describe('resolveGuardInstallTarget', () => {
  it('resolves verified user and project paths', async () => {
    const env = { homeDir: '/home/dev', platform: 'linux' as const }
    expect(await resolveGuardInstallTarget('codex', 'user', env)).toEqual({
      ok: true,
      path: '/home/dev/.codex/hooks.json',
    })
    expect(await resolveGuardInstallTarget('claude-code', 'user', env)).toEqual(
      { ok: true, path: '/home/dev/.claude/settings.json' }
    )
    expect(await resolveGuardInstallTarget('muse-code', 'user', env)).toEqual({
      ok: true,
      path: '/home/dev/.config/muse/settings.json',
    })
    expect(
      await resolveGuardInstallTarget('codex', 'project', env, {
        projectRoot: '/repo',
      })
    ).toEqual({ ok: true, path: '/repo/.codex/hooks.json' })
    expect(await resolveGuardInstallTarget('gemini-cli', 'user', env)).toEqual({
      ok: true,
      path: '/home/dev/.gemini/settings.json',
    })
    expect(
      await resolveGuardInstallTarget('gemini-cli', 'project', env, {
        projectRoot: '/repo',
      })
    ).toEqual({ ok: true, path: '/repo/.gemini/settings.json' })
    expect(await resolveGuardInstallTarget('cursor', 'user', env)).toEqual({
      ok: true,
      path: '/home/dev/.cursor/hooks.json',
    })
    expect(await resolveGuardInstallTarget('copilot-cli', 'user', env)).toEqual(
      { ok: true, path: '/home/dev/.copilot/hooks/876.json' }
    )
    expect(
      await resolveGuardInstallTarget('copilot-cli', 'project', env, {
        projectRoot: '/repo',
      })
    ).toEqual({ ok: true, path: '/repo/.github/hooks/876.json' })
    expect(await resolveGuardInstallTarget('codex', 'project', env)).toEqual({
      ok: false,
      error: 'project scope needs a repository root',
    })
  })

  it('refuses managed scope without an explicit path', async () => {
    const homeDir = await mkdtemp(join(tmpdir(), 'live-install-'))
    const env = { homeDir, platform: 'linux' as const }
    const codex = await resolveGuardInstallTarget('codex', 'managed', env)
    expect(codex.ok).toBe(false)
    if (!codex.ok) expect(codex.error).toContain('requirements.toml')
    const explicit = await resolveGuardInstallTarget('codex', 'managed', env, {
      managedPath: '/etc/codex/hooks.json',
    })
    expect(explicit).toEqual({ ok: true, path: '/etc/codex/hooks.json' })
    // Documented managed paths are attempted (EACCES guides elevation);
    // undocumented ones refuse instead of guessing.
    expect(
      await resolveGuardInstallTarget('copilot-cli', 'managed', env)
    ).toEqual({ ok: true, path: '/etc/github-copilot/policy.d/876.json' })
    expect(await resolveGuardInstallTarget('cursor', 'managed', env)).toEqual({
      ok: false,
      error: expect.stringContaining('MDM'),
    })
  })

  it('resolves muse managed hooks from the configured path only', async () => {
    const homeDir = await mkdtemp(join(tmpdir(), 'live-install-'))
    const env = { homeDir, platform: 'linux' as const }
    const missing = await resolveGuardInstallTarget('muse-code', 'managed', env)
    expect(missing.ok).toBe(false)
    const settingsDir = join(homeDir, '.config', 'muse')
    const { mkdir } = await import('node:fs/promises')
    await mkdir(settingsDir, { recursive: true })
    await writeFile(
      join(settingsDir, 'settings.json'),
      JSON.stringify({ managed_hooks_path: '/opt/muse-hooks' })
    )
    expect(
      await resolveGuardInstallTarget('muse-code', 'managed', env)
    ).toEqual({ ok: true, path: '/opt/muse-hooks/hooks.json' })
  })
})

describe('mergeGuardHooks', () => {
  it('writes a fresh config from the template', () => {
    const merged = mergeGuardHooks('codex', null, guardHookTemplate('codex'))
    expect(merged.ok).toBe(true)
    if (!merged.ok) return
    expect(merged.changed).toBe(true)
    expect(JSON.parse(merged.merged).hooks.PreToolUse).toHaveLength(1)
  })

  it('preserves foreign hooks and replaces stale 876 entries', () => {
    const template = guardHookTemplate('codex')
    const existing = JSON.stringify({
      description: 'mine',
      hooks: {
        PreToolUse: [
          {
            matcher: 'Bash',
            hooks: [{ type: 'command', command: 'echo hi', timeout: 5 }],
          },
          {
            hooks: [
              {
                type: 'command',
                command: '876-guard pretooluse codex --old-flag',
                timeout: 5,
              },
            ],
          },
        ],
      },
    })
    const merged = mergeGuardHooks('codex', existing, template)
    expect(merged.ok).toBe(true)
    if (!merged.ok) return
    expect(merged.changed).toBe(true)
    const parsed = JSON.parse(merged.merged)
    expect(parsed.description).toBe('mine')
    const groups = parsed.hooks.PreToolUse
    expect(groups).toHaveLength(2)
    expect(groups[0].hooks[0].command).toBe('echo hi')
    expect(groups[1]).toEqual(template.hooks.PreToolUse[0])
    // Idempotent: merging again reports no change.
    const again = mergeGuardHooks('codex', merged.merged, template)
    expect(again.ok).toBe(true)
    if (!again.ok) return
    expect(again.changed).toBe(false)
  })

  it('merges flat native entries for cursor-family harnesses', async () => {
    const homeDir = await mkdtemp(join(tmpdir(), 'live-install-'))
    const env = { homeDir, platform: 'linux' as const }
    const first = await installGuardHooks('cursor', 'user', env)
    expect(first).toMatchObject({
      ok: true,
      path: join(homeDir, '.cursor', 'hooks.json'),
      changed: true,
    })
    if (!first.ok) return
    const raw = JSON.parse(await readFile(first.path, 'utf8'))
    expect(raw.version).toBe(1)
    expect(raw.hooks['preToolUse'][0]).toMatchObject({
      command: '876-guard pretooluse cursor',
      failClosed: true,
    })
    expect(await inspectGuardInstall('cursor', 'user', env)).toMatchObject({
      state: 'current',
    })
    // Foreign entries survive; stale 876 entries upgrade.
    raw.hooks['preToolUse'].unshift({ command: 'echo hi' })
    raw.hooks['preToolUse'][1].timeout = 5
    await writeFile(first.path, JSON.stringify(raw))
    expect(await inspectGuardInstall('cursor', 'user', env)).toMatchObject({
      state: 'stale',
    })
    const upgraded = await installGuardHooks('cursor', 'user', env)
    expect(upgraded).toMatchObject({ ok: true, changed: true })
    const fresh = JSON.parse(await readFile(first.path, 'utf8'))
    expect(fresh.hooks['preToolUse'][0]).toEqual({ command: 'echo hi' })
    expect(fresh.hooks['preToolUse'][1]).toMatchObject({
      command: '876-guard pretooluse cursor',
      timeout: 30,
    })
  })

  it('merges exec-style entries for copilot-cli', async () => {
    const homeDir = await mkdtemp(join(tmpdir(), 'live-install-'))
    const env = { homeDir, platform: 'linux' as const }
    const installed = await installGuardHooks('copilot-cli', 'user', env)
    expect(installed).toMatchObject({
      ok: true,
      path: join(homeDir, '.copilot', 'hooks', '876.json'),
      changed: true,
    })
    expect(await inspectGuardInstall('copilot-cli', 'user', env)).toMatchObject(
      { state: 'current' }
    )
  })

  it('preserves documented Gemini matcher groups while upgrading guard hooks', async () => {
    const fixture = await readFile(
      fileURLToPath(
        new URL('./fixtures/gemini-hooks-settings.json', import.meta.url)
      ),
      'utf8'
    )
    const template = guardHookTemplate('gemini-cli')
    const merged = mergeGuardHooks('gemini-cli', fixture, template)
    expect(merged.ok).toBe(true)
    if (!merged.ok) return
    const hooks = JSON.parse(merged.merged).hooks
    expect(hooks.BeforeTool[0]).toEqual(JSON.parse(fixture).hooks.BeforeTool[0])
    expect(hooks.BeforeTool[1]).toEqual(template.hooks.BeforeTool[0])
    expect(
      mergeGuardHooks('gemini-cli', merged.merged, template)
    ).toMatchObject({
      ok: true,
      changed: false,
    })
  })

  it('refuses to overwrite malformed configs', () => {
    const template = guardHookTemplate('codex')
    expect(mergeGuardHooks('codex', 'not json', template)).toMatchObject({
      ok: false,
    })
    expect(mergeGuardHooks('codex', '[1,2]', template)).toMatchObject({
      ok: false,
    })
    expect(mergeGuardHooks('codex', '{"hooks": []}', template)).toMatchObject({
      ok: false,
    })
    expect(
      mergeGuardHooks('codex', '{"hooks": {"PreToolUse": {}}}', template)
    ).toMatchObject({ ok: false })
  })
})

describe('installGuardHooks', () => {
  it('installs, reports current on rerun, and upgrades stale entries', async () => {
    const homeDir = await mkdtemp(join(tmpdir(), 'live-install-'))
    const env = { homeDir, platform: 'linux' as const }
    const first = await installGuardHooks('codex', 'user', env)
    expect(first).toMatchObject({
      ok: true,
      path: join(homeDir, '.codex', 'hooks.json'),
      changed: true,
    })
    const second = await installGuardHooks('codex', 'user', env)
    expect(second).toMatchObject({ ok: true, changed: false })

    // Stale 876 entry gets upgraded in place.
    if (!first.ok) return
    const raw = JSON.parse(await readFile(first.path, 'utf8'))
    raw.hooks.PreToolUse[0].hooks[0].command = '876-guard pretooluse codex'
    raw.hooks.PreToolUse[0].hooks[0].timeout = 600
    await writeFile(first.path, JSON.stringify(raw))
    const upgraded = await installGuardHooks('codex', 'user', env)
    expect(upgraded).toMatchObject({ ok: true, changed: true })
    const fresh = JSON.parse(await readFile(first.path, 'utf8'))
    expect(fresh.hooks.PreToolUse[0].hooks[0]).toMatchObject({
      command: '876-guard pretooluse codex',
      timeout: 30,
    })
  })

  it('fails closed on malformed configs', async () => {
    const homeDir = await mkdtemp(join(tmpdir(), 'live-install-'))
    const env = { homeDir, platform: 'linux' as const }
    const path = join(homeDir, '.codex', 'hooks.json')
    const { mkdir } = await import('node:fs/promises')
    await mkdir(join(homeDir, '.codex'), { recursive: true })
    await writeFile(path, 'nope')
    const result = await installGuardHooks('codex', 'user', env)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error).toContain('not valid JSON')
    expect(await readFile(path, 'utf8')).toBe('nope')
  })
})

describe('inspectGuardInstall', () => {
  it('distinguishes current, stale, missing, and unparseable', async () => {
    const homeDir = await mkdtemp(join(tmpdir(), 'live-install-'))
    const env = { homeDir, platform: 'linux' as const }
    expect(await inspectGuardInstall('codex', 'user', env)).toMatchObject({
      state: 'missing',
    })
    await installGuardHooks('codex', 'user', env)
    expect(await inspectGuardInstall('codex', 'user', env)).toMatchObject({
      state: 'current',
    })
    const path = join(homeDir, '.codex', 'hooks.json')
    const raw = JSON.parse(await readFile(path, 'utf8'))
    raw.hooks.PreToolUse[0].hooks[0].timeout = 600
    await writeFile(path, JSON.stringify(raw))
    expect(await inspectGuardInstall('codex', 'user', env)).toMatchObject({
      state: 'stale',
    })
    delete raw.hooks.PreToolUse
    await writeFile(path, JSON.stringify(raw))
    expect(await inspectGuardInstall('codex', 'user', env)).toMatchObject({
      state: 'missing',
    })
    await writeFile(path, 'garbage')
    expect(await inspectGuardInstall('codex', 'user', env)).toMatchObject({
      state: 'unparseable',
    })
    expect(await inspectGuardInstall('codex', 'managed', env)).toMatchObject({
      state: 'unresolved',
      path: null,
    })
  })
})
