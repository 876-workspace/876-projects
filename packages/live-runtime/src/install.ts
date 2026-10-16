import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { GuardHarness } from './adapters/types'
import {
  guardHookTemplate,
  templateHookShape,
  type GuardHookTemplate,
} from './guard-templates'

export type GuardInstallScope = 'user' | 'project' | 'managed'

export type GuardInstallEnv = {
  homeDir: string
  platform?: NodeJS.Platform
}

export type GuardInstallTarget =
  { ok: true; path: string } | { ok: false; error: string }

const GUARD_COMMAND_PREFIX = '876-guard '

const MANAGED_GUIDANCE: Record<GuardHarness, string> = {
  'claude-code':
    'Claude Code managed hooks are admin-owned (MDM/managed settings with allowManagedHooksOnly). Distribute the 876 guard template through your device policy; see the live-runtime README.',
  codex:
    'Codex managed hooks come from enterprise requirements.toml ([hooks] plus features.hooks = true). User-scope hooks additionally need one-time hash trust via /hooks in Codex.',
  'muse-code':
    'Muse managed hooks load from the admin-configured managed_hooks_path. Set managed_hooks_env_vars for the PROJECTS_* ids, or pass --managed-path with an explicit directory you control.',
  'gemini-cli':
    'Gemini managed hooks live in the admin-owned system settings. Rerun elevated to write them, or pass --managed-path with an explicit file you control.',
  cursor:
    'Cursor managed hooks are enterprise MDM/dashboard owned. Distribute the 876 guard template through your device policy, or pass --managed-path with an explicit file you control.',
  'copilot-cli':
    'Copilot managed hooks are root-owned policy files. Rerun elevated to write them, or pass --managed-path with an explicit file you control.',
}

/**
 * First-party-documented managed hook paths. Attempted directly (an EACCES
 * tells the operator to rerun elevated); harnesses without a documented
 * managed path refuse with guidance instead of guessing.
 */
const DOCUMENTED_MANAGED_PATHS: Partial<Record<GuardHarness, string>> = {
  'gemini-cli': '/etc/gemini-cli/settings.json',
  'copilot-cli': '/etc/github-copilot/policy.d/876.json',
}

/**
 * Resolve the hook-config file for one harness/scope. Managed paths are
 * admin-owned and never guessed: Muse resolves managed_hooks_path from
 * the existing user settings, and every harness accepts an explicit
 * operator path. Anything else refuses with guidance.
 */
export async function resolveGuardInstallTarget(
  harness: GuardHarness,
  scope: GuardInstallScope,
  env: GuardInstallEnv,
  options: { projectRoot?: string; managedPath?: string } = {}
): Promise<GuardInstallTarget> {
  if (scope === 'user') {
    switch (harness) {
      case 'claude-code':
        return { ok: true, path: join(env.homeDir, '.claude', 'settings.json') }
      case 'codex':
        return { ok: true, path: join(env.homeDir, '.codex', 'hooks.json') }
      case 'muse-code':
        return {
          ok: true,
          path: join(env.homeDir, '.config', 'muse', 'settings.json'),
        }
      case 'gemini-cli':
        return {
          ok: true,
          path: join(env.homeDir, '.gemini', 'settings.json'),
        }
      case 'cursor':
        return { ok: true, path: join(env.homeDir, '.cursor', 'hooks.json') }
      case 'copilot-cli':
        return {
          ok: true,
          path: join(env.homeDir, '.copilot', 'hooks', '876.json'),
        }
    }
  }
  if (scope === 'project') {
    if (!options.projectRoot)
      return { ok: false, error: 'project scope needs a repository root' }
    switch (harness) {
      case 'claude-code':
        return {
          ok: true,
          path: join(options.projectRoot, '.claude', 'settings.json'),
        }
      case 'codex':
        return {
          ok: true,
          path: join(options.projectRoot, '.codex', 'hooks.json'),
        }
      case 'muse-code':
        return {
          ok: true,
          path: join(options.projectRoot, '.muse', 'hooks.json'),
        }
      case 'gemini-cli':
        return {
          ok: true,
          path: join(options.projectRoot, '.gemini', 'settings.json'),
        }
      case 'cursor':
        return {
          ok: true,
          path: join(options.projectRoot, '.cursor', 'hooks.json'),
        }
      case 'copilot-cli':
        return {
          ok: true,
          path: join(options.projectRoot, '.github', 'hooks', '876.json'),
        }
    }
  }
  if (options.managedPath) return { ok: true, path: options.managedPath }
  const documented = DOCUMENTED_MANAGED_PATHS[harness]
  if (documented) return { ok: true, path: documented }
  if (harness === 'muse-code') {
    try {
      const raw = await readFile(
        join(env.homeDir, '.config', 'muse', 'settings.json'),
        'utf8'
      )
      const parsed = JSON.parse(raw) as { managed_hooks_path?: unknown }
      if (
        typeof parsed.managed_hooks_path === 'string' &&
        parsed.managed_hooks_path.trim()
      )
        return {
          ok: true,
          path: join(parsed.managed_hooks_path.trim(), 'hooks.json'),
        }
    } catch {
      // Fall through to the guidance refusal.
    }
  }
  return { ok: false, error: MANAGED_GUIDANCE[harness] }
}

type HookGroup = {
  matcher?: string
  hooks: Array<Record<string, unknown>>
}

function isHookGroup(value: unknown): value is HookGroup {
  if (typeof value !== 'object' || value === null) return false
  const hooks = (value as { hooks?: unknown }).hooks
  return (
    Array.isArray(hooks) &&
    hooks.every((entry) => typeof entry === 'object' && entry !== null)
  )
}

function groupHasGuard(group: HookGroup): boolean {
  return group.hooks.some(
    (entry) =>
      typeof entry['command'] === 'string' &&
      (entry['command'] as string).startsWith(GUARD_COMMAND_PREFIX)
  )
}

function flatEntryHasGuard(entry: unknown): boolean {
  if (typeof entry !== 'object' || entry === null) return false
  const record = entry as Record<string, unknown>
  if (
    typeof record['command'] === 'string' &&
    record['command'].startsWith(GUARD_COMMAND_PREFIX)
  )
    return true
  if (record['exec'] === '876-guard') return true
  if (
    Array.isArray(record['args']) &&
    record['args'].some(
      (arg) => typeof arg === 'string' && arg.includes('876-guard')
    )
  )
    return true
  return false
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/**
 * Merge the 876 guard entries into an existing hook config. Stale 876
 * entries are replaced (upgrade-aware), every non-876 entry is preserved,
 * and unparseable configs refuse instead of clobbering. Grouped harnesses
 * (claude/codex/muse/gemini) merge matcher groups; flat harnesses
 * (cursor/copilot) merge native hook entries.
 */
export function mergeGuardHooks(
  harness: GuardHarness,
  existingRaw: string | null,
  template: GuardHookTemplate
):
  | { ok: true; merged: string; changed: boolean }
  | { ok: false; error: string } {
  let existing: Record<string, unknown> = {}
  if (existingRaw !== null) {
    if (!existingRaw.trim()) {
      existing = {}
    } else {
      try {
        const parsed: unknown = JSON.parse(existingRaw)
        if (
          typeof parsed !== 'object' ||
          parsed === null ||
          Array.isArray(parsed)
        )
          return {
            ok: false,
            error: 'hook config is not a JSON object; refusing to overwrite',
          }
        existing = parsed as Record<string, unknown>
      } catch {
        return {
          ok: false,
          error: 'hook config is not valid JSON; refusing to overwrite',
        }
      }
    }
  }
  const rawHooks = existing['hooks']
  if (
    rawHooks !== undefined &&
    (typeof rawHooks !== 'object' ||
      rawHooks === null ||
      Array.isArray(rawHooks))
  )
    return {
      ok: false,
      error: 'hook config "hooks" is not an object; refusing to overwrite',
    }
  const hooks = { ...((rawHooks ?? {}) as Record<string, unknown>) }
  const shape = templateHookShape(harness)
  for (const [event, entries] of Object.entries(template.hooks)) {
    const current = hooks[event]
    if (current !== undefined && !Array.isArray(current))
      return {
        ok: false,
        error: `hook config event "${event}" is not an array; refusing to overwrite`,
      }
    const kept = ((current ?? []) as unknown[]).filter((entry) => {
      if (shape === 'grouped') {
        if (!isHookGroup(entry)) return true
        return !groupHasGuard(entry)
      }
      return !flatEntryHasGuard(entry)
    })
    hooks[event] = [...kept, ...cloneJson(entries)]
  }
  const merged = {
    ...existing,
    // Flat configs carry a top-level version: adopt the template's on
    // fresh installs, never downgrade one the operator already has.
    ...(template.version !== undefined && existing['version'] === undefined
      ? { version: template.version }
      : {}),
    hooks,
  }
  const text = `${JSON.stringify(merged, null, 2)}\n`
  const changed =
    existingRaw === null ||
    JSON.stringify(JSON.parse(existingRaw.length ? existingRaw : '{}')) !==
      JSON.stringify(merged)
  return { ok: true, merged: text, changed }
}

export type GuardInstallResult =
  | { ok: true; path: string; changed: boolean }
  | { ok: false; path: string | null; error: string }

export async function installGuardHooks(
  harness: GuardHarness,
  scope: GuardInstallScope,
  env: GuardInstallEnv,
  options: { projectRoot?: string; managedPath?: string } = {}
): Promise<GuardInstallResult> {
  const target = await resolveGuardInstallTarget(harness, scope, env, options)
  if (!target.ok) return { ok: false, path: null, error: target.error }
  let existingRaw: string | null = null
  try {
    existingRaw = await readFile(target.path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
      return {
        ok: false,
        path: target.path,
        error: `cannot read ${target.path}: ${error instanceof Error ? error.message : 'unknown'}`,
      }
  }
  const merged = mergeGuardHooks(
    harness,
    existingRaw,
    guardHookTemplate(harness)
  )
  if (!merged.ok) return { ok: false, path: target.path, error: merged.error }
  if (!merged.changed) return { ok: true, path: target.path, changed: false }
  try {
    await mkdir(dirname(target.path), { recursive: true })
    await writeFile(target.path, merged.merged, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EACCES')
      return {
        ok: false,
        path: target.path,
        error: `permission denied writing ${target.path}; rerun elevated or pick another scope`,
      }
    return {
      ok: false,
      path: target.path,
      error: `cannot write ${target.path}: ${error instanceof Error ? error.message : 'unknown'}`,
    }
  }
  return { ok: true, path: target.path, changed: true }
}

export type GuardInstallState =
  'current' | 'stale' | 'missing' | 'unparseable' | 'unresolved'

function normalizeGroup(group: HookGroup): string {
  return JSON.stringify({
    matcher: group.matcher ?? null,
    hooks: group.hooks.map((entry) => ({
      type: entry['type'] ?? null,
      command: entry['command'] ?? null,
      timeout: entry['timeout'] ?? null,
      onFailure: entry['onFailure'] ?? null,
    })),
  })
}

/** Inspect one installed config without writing (doctor surface). */
export async function inspectGuardInstall(
  harness: GuardHarness,
  scope: GuardInstallScope,
  env: GuardInstallEnv,
  options: { projectRoot?: string; managedPath?: string } = {}
): Promise<{ state: GuardInstallState; path: string | null }> {
  const target = await resolveGuardInstallTarget(harness, scope, env, options)
  if (!target.ok) return { state: 'unresolved', path: null }
  let raw: string
  try {
    raw = await readFile(target.path, 'utf8')
  } catch (error) {
    return {
      state:
        (error as NodeJS.ErrnoException).code === 'ENOENT'
          ? 'missing'
          : 'unparseable',
      path: target.path,
    }
  }
  let parsed: Record<string, unknown>
  try {
    const value: unknown = JSON.parse(raw)
    if (typeof value !== 'object' || value === null || Array.isArray(value))
      return { state: 'unparseable', path: target.path }
    parsed = value as Record<string, unknown>
  } catch {
    return { state: 'unparseable', path: target.path }
  }
  const template = guardHookTemplate(harness)
  const hooks = parsed['hooks']
  if (typeof hooks !== 'object' || hooks === null || Array.isArray(hooks))
    return { state: 'missing', path: target.path }
  const shape = templateHookShape(harness)
  for (const [event, entries] of Object.entries(template.hooks)) {
    const current = (hooks as Record<string, unknown>)[event]
    if (!Array.isArray(current)) return { state: 'missing', path: target.path }
    if (shape === 'grouped') {
      const installed = current.filter(isHookGroup).filter(groupHasGuard)
      if (installed.length !== entries.length)
        return { state: 'stale', path: target.path }
      const want = entries
        .map((entry) => {
          const group = entry as unknown as HookGroup
          return normalizeGroup({ matcher: group.matcher, hooks: group.hooks })
        })
        .sort()
      const have = installed.map(normalizeGroup).sort()
      if (JSON.stringify(want) !== JSON.stringify(have))
        return { state: 'stale', path: target.path }
    } else {
      const installed = current.filter(flatEntryHasGuard)
      if (installed.length !== entries.length)
        return { state: 'stale', path: target.path }
      const want = entries.map((entry) => JSON.stringify(entry)).sort()
      const have = installed.map((entry) => JSON.stringify(entry)).sort()
      if (JSON.stringify(want) !== JSON.stringify(have))
        return { state: 'stale', path: target.path }
    }
  }
  return { state: 'current', path: target.path }
}
