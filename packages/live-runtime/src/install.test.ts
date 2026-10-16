import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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
    const merged = mergeGuardHooks(null, guardHookTemplate('codex'))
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
    const merged = mergeGuardHooks(existing, template)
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
    const again = mergeGuardHooks(merged.merged, template)
    expect(again.ok).toBe(true)
    if (!again.ok) return
    expect(again.changed).toBe(false)
  })

  it('refuses to overwrite malformed configs', () => {
    const template = guardHookTemplate('codex')
    expect(mergeGuardHooks('not json', template)).toMatchObject({ ok: false })
    expect(mergeGuardHooks('[1,2]', template)).toMatchObject({ ok: false })
    expect(mergeGuardHooks('{"hooks": []}', template)).toMatchObject({
      ok: false,
    })
    expect(
      mergeGuardHooks('{"hooks": {"PreToolUse": {}}}', template)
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
