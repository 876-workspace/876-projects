import type {
  AgentCapability,
  AgentResourceScope,
} from '@876/projects/agent-authority'
import type { ProjectsOperatorClient } from '@876/projects/operator'

import type { Config } from './config.js'

/**
 * Server-verified delegated identity. Launchers mint a short-lived token for
 * each worker execution; the MCP server verifies it at startup and before
 * every tool invocation, then
 * derives the worker role and grant from the verified claims. This
 * supersedes the transitional PROJECTS_WORKER_* env grant channels whenever
 * both are present.
 */
export const DELEGATION_TOKEN_ENV = 'PROJECTS_DELEGATION_TOKEN'

export interface DelegationPrincipal {
  role: 'worker' | 'orchestrator'
  readIssueIds?: string[]
  extraIssueGrants?: { issueId: string; capability: string }[]
  briefKind?: string | null
  briefScopePaths?: string[]
  briefForbiddenPaths?: string[]
  grant: AgentResourceScope
  /** Null means the full worker capability set. */
  capabilities: AgentCapability[] | null
  /** Unix seconds; gates fail closed past expiry. */
  expiresAt: number
}

export class DelegationError extends Error {
  override name = 'DelegationError'
}

/**
 * Resolves the caller principal from the delegation token channel. Returns
 * null when no token is configured (env-grant fallback applies). Throws
 * DelegationError when a token is present but rejected, so misconfigured
 * workers fail loudly instead of silently losing authority.
 */
export async function resolveDelegationPrincipal(
  client: ProjectsOperatorClient,
  config: Config,
  env: Record<string, string | undefined> = process.env
): Promise<DelegationPrincipal | null> {
  const raw = config.delegationToken ?? env[DELEGATION_TOKEN_ENV]?.trim()
  if (!raw) return null
  const result = await client.delivery.delegation.verify(
    config.organizationId,
    raw
  )
  if (result.error !== null)
    throw new DelegationError(
      `Delegation token rejected: ${result.error.message} (${result.error.code})`
    )
  const claims = result.data
  return {
    role: claims.scopeRole === 'orchestrator' ? 'orchestrator' : 'worker',
    ...(claims.readIssueIds !== undefined
      ? { readIssueIds: claims.readIssueIds }
      : {}),
    ...(claims.extraIssueGrants !== undefined
      ? { extraIssueGrants: claims.extraIssueGrants }
      : {}),
    ...(claims.briefKind !== undefined ? { briefKind: claims.briefKind } : {}),
    ...(claims.briefScopePaths !== undefined
      ? { briefScopePaths: claims.briefScopePaths }
      : {}),
    ...(claims.briefForbiddenPaths !== undefined
      ? { briefForbiddenPaths: claims.briefForbiddenPaths }
      : {}),
    grant: {
      projectId: claims.projectId,
      runId: claims.runId,
      issueIds: claims.issueIds,
      executionId: claims.executionId,
    },
    capabilities: (claims.capabilities ?? null) as AgentCapability[] | null,
    expiresAt: claims.expiresAt,
  }
}
