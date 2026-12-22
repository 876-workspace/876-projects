import { hostname } from 'node:os'
import {
  buildRouteHealthScopeKey,
  type AgentRouteHealth,
} from '@876/projects/route-health'

import { accountInstance } from './observer.js'
import type { UsageLedger } from './usage-ledger.js'
import { machineConfig } from './machine.js'
import { sameAccountRef } from '@876/projects'

/** Record the recovery action and machine without publishing provider output. */
export async function authRefusalDetail(
  harness: string,
  detail: string,
  homeDir: string
): Promise<string> {
  if (
    harness !== 'codex' ||
    !/refresh token (?:was |has been )?(?:revoked|already used)/i.test(detail)
  )
    return detail
  const { label } = await machineConfig(homeDir).catch(() => ({
    label: hostname(),
  }))
  return `Codex refresh token revoked on ${label}. Sign in separately on that machine with codex login --device-auth.`
}

const INSTALL_PREFIX = 'install:'

/**
 * The install a sign-in refusal belongs to: this machine and the harness's
 * config folder. A refusal is recorded under it (in the record's bucket), so
 * one install's stale login never blocks another install of the account.
 */
export function installScope(
  machineId: string | null | undefined,
  harness: string,
  env: Record<string, string | undefined> | undefined,
  homeDir: string
): string {
  const location = accountInstance(harness, env ?? {}, homeDir) ?? '~'
  return `${INSTALL_PREFIX}${machineId ?? 'local'}:${location}`
    .replaceAll('|', '/')
    .slice(0, 100)
}

/** "~/.codex on machine hz-main" for an install scope. */
export function describeInstall(scope: string): string {
  const rest = scope.slice(INSTALL_PREFIX.length)
  const split = rest.indexOf(':')
  return split < 0
    ? rest
    : `${rest.slice(split + 1)} on machine ${rest.slice(0, split)}`
}

/** The newest record per scope across the server's and this machine's route health. */
function latestRoutes(routes: readonly AgentRouteHealth[]): AgentRouteHealth[] {
  const latest = new Map<string, AgentRouteHealth>()
  for (const route of routes) {
    const previous = latest.get(route.scopeKey)
    if (!previous || route.observedAt >= previous.observedAt)
      latest.set(route.scopeKey, route)
  }
  return [...latest.values()]
}

/** Sign-in refusals on an account that still hold, newest record per install. */
function authRefusals(
  routes: readonly AgentRouteHealth[],
  harness: string,
  accountRef: string | null | undefined
): AgentRouteHealth[] {
  if (!accountRef) return []
  return latestRoutes(routes).filter(
    (route) =>
      route.status === 'suspended' &&
      route.reason === 'auth' &&
      route.harnessKey === harness &&
      sameAccountRef(route.accountRef, accountRef) &&
      route.bucket?.startsWith(INSTALL_PREFIX)
  )
}

/**
 * The sign-in refusal that still holds on this install of the account, or
 * null. A later healthy record (a successful quota read or worker run on the
 * same install) replaces it.
 */
export function accountRefusal(
  routes: readonly AgentRouteHealth[],
  harness: string,
  accountRef: string | null | undefined,
  install: string
): AgentRouteHealth | null {
  return (
    authRefusals(routes, harness, accountRef).find(
      (route) => route.bucket === install
    ) ?? null
  )
}

/** Sign-in refusals other installs of the account hit; they never block this one. */
export function otherInstallRefusals(
  routes: readonly AgentRouteHealth[],
  harness: string,
  accountRef: string | null | undefined,
  install: string
): AgentRouteHealth[] {
  return authRefusals(routes, harness, accountRef).filter(
    (route) => route.bucket !== install
  )
}

/** The route health record of a sign-in refusal on one install. */
export function installRefusalRecord(input: {
  harness: string
  accountRef: string
  install: string
  detail: string | null
  observedAt: number
  observedByExecutionId: string | null
}): AgentRouteHealth {
  const scopeKey = buildRouteHealthScopeKey({
    harnessKey: input.harness,
    accountRef: input.accountRef,
    model: null,
    bucket: input.install,
  })
  return {
    id: `local:${scopeKey}`,
    scopeKey,
    harnessKey: input.harness,
    accountRef: input.accountRef,
    model: null,
    bucket: input.install,
    status: 'suspended',
    reason: 'auth',
    resetAt: null,
    detail: input.detail,
    observedAt: input.observedAt,
    observedByExecutionId: input.observedByExecutionId,
    createdAt: input.observedAt,
    updatedAt: input.observedAt,
  }
}

/**
 * Clears this install's recorded sign-in refusal after a successful quota
 * read or worker run on it. Returns true when a refusal was cleared.
 */
export async function clearAccountRefusal(
  ledger: Pick<UsageLedger, 'routes' | 'recordRoute'>,
  harness: string,
  accountRef: string | null | undefined,
  install: string,
  now: number,
  serverRoutes: readonly AgentRouteHealth[] = []
): Promise<boolean> {
  const routes = await ledger.routes().catch(() => [])
  const refusal = accountRefusal(
    [...serverRoutes, ...routes],
    harness,
    accountRef,
    install
  )
  if (!refusal || now <= refusal.observedAt) return false
  await ledger.recordRoute({
    ...refusal,
    status: 'healthy',
    observedByExecutionId: null,
    observedAt: now,
    updatedAt: now,
  })
  return true
}
