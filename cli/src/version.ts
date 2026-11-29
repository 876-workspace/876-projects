import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { packageDirOf } from '@876/projects/agent-tools/build-provenance'
import {
  MIN_CLIENT_VERSION,
  parseClientVersion,
  type ClientIdentity,
} from '@876/projects/client-compat'

declare const __AGENT_RUNTIME_VERSION__: string | undefined
declare const __AGENT_RUNTIME_COMMIT__: string | undefined

function injected(value: string | undefined): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function readCliPackageVersion(): string | null {
  const pkgDir = packageDirOf(import.meta.url)
  if (!pkgDir) return null
  try {
    const raw = JSON.parse(
      readFileSync(join(pkgDir, 'package.json'), 'utf8')
    ) as { version?: unknown }
    return typeof raw.version === 'string'
      ? parseClientVersion(raw.version)
      : null
  } catch {
    return null
  }
}

/**
 * Valid SemVer version for `x-projects-client-version` headers sent by CLI
 * callers. Prefers the bundler-injected package version and falls back to
 * `cli/package.json` when running unbundled from source (e.g. vitest or tsx).
 */
export function cliClientVersion(): string {
  const injectedVersion = injected(
    typeof __AGENT_RUNTIME_VERSION__ === 'undefined'
      ? undefined
      : __AGENT_RUNTIME_VERSION__
  )
  return (
    parseClientVersion(injectedVersion) ??
    readCliPackageVersion() ??
    MIN_CLIENT_VERSION
  )
}

/** Projects API client identity header payload for CLI callers. */
export function cliClientIdentity(): ClientIdentity {
  const revision = injected(
    typeof __AGENT_RUNTIME_COMMIT__ === 'undefined'
      ? undefined
      : __AGENT_RUNTIME_COMMIT__
  )
  return {
    name: 'projects-cli',
    version: cliClientVersion(),
    ...(revision ? { revision } : {}),
  }
}

/**
 * Build provenance for agent-facing procedures (P13). The bundler injects
 * the package version and source commit; unbundled runs (tests, tsx)
 * report explicit unknowns instead of guessing.
 */
export function agentRuntimeProvenance(): {
  name: string
  version: string
  commit: string
} {
  const version =
    typeof __AGENT_RUNTIME_VERSION__ === 'undefined'
      ? undefined
      : __AGENT_RUNTIME_VERSION__
  const commit =
    typeof __AGENT_RUNTIME_COMMIT__ === 'undefined'
      ? undefined
      : __AGENT_RUNTIME_COMMIT__
  return {
    name: '@876/agent-runtime',
    version: injected(version) ?? 'dev',
    commit: injected(commit) ?? 'unknown',
  }
}
