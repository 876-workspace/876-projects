/**
 * Client/API compatibility contract.
 *
 * Agents must run an MCP (or CLI) that matches the API it talks to. A build
 * revision is not orderable, so compatibility is decided by an integer
 * `contract` that every client build embeds and the API checks:
 *
 * - `PROJECTS_CLIENT_CONTRACT` is the contract this SDK build speaks. Bump it
 *   whenever an API change would make clients built before it misbehave
 *   (renamed or removed fields, tightened enums, new required parameters).
 *   Additive response fields do not require a bump because response parsing
 *   tolerates them.
 * - `MIN_SUPPORTED_CLIENT_CONTRACT` is the oldest contract the API still
 *   serves. Raise it only together with the bump that breaks older clients.
 *
 * Clients that send no contract are `unidentified`: they are served (the
 * browser, the CLI and third-party integrations never send one) but
 * flagged so operators can see them.
 */

export const CLIENT_NAME_HEADER = 'x-projects-client'
export const CLIENT_REVISION_HEADER = 'x-projects-client-revision'
export const CLIENT_CONTRACT_HEADER = 'x-projects-client-contract'
export const CLIENT_STATUS_HEADER = 'x-projects-client-status'
export const MIN_CLIENT_CONTRACT_HEADER = 'x-projects-min-client-contract'

/** Contract introduced with scoped (tenant-aware) guidance, PR #99. */
export const PROJECTS_CLIENT_CONTRACT = 1
export const MIN_SUPPORTED_CLIENT_CONTRACT = 1

export const CLIENT_OUTDATED_ERROR_CODE = 'projects/client-outdated'

export const MCP_OUTDATED_CAUSE =
  'This MCP build is older than the Projects API; rebuild or update.'

export type ClientIdentity = {
  name: string
  version?: string | undefined
  revision: string
  contract: number
}

export type ClientCompatibility =
  | { status: 'supported' }
  | { status: 'unidentified' }
  | {
      status: 'unsupported'
      /** Actionable text for an agent or operator. */
      message: string
    }

export const MCP_UPDATE_INSTRUCTION =
  'Rebuild the agent tools from a clean origin/main checkout with `pnpm --dir <repo> agent-tools:build`, then restart the harness. Do not point PROJECTS_MCP_DIR at a feature branch.'

export function clientOutdatedMessage(input: {
  name?: string | undefined
  revision?: string | undefined
  contract?: number | null | undefined
  minContract?: number | null | undefined
  minimum?: string | number | undefined
  received?: string | number | undefined
}): string {
  const who = `${input.name ?? 'client'}${input.revision ? ` revision ${input.revision}` : ''}`
  if (
    input.contract !== undefined &&
    input.contract !== null &&
    input.minContract !== undefined &&
    input.minContract !== null
  ) {
    return `${MCP_OUTDATED_CAUSE} This ${who} (contract ${input.contract}) is older than this Projects API supports (minimum contract ${input.minContract}). ${MCP_UPDATE_INSTRUCTION}`
  }
  const minLabel = input.minimum ?? input.minContract ?? 'current'
  const recLabel = input.received ?? input.revision ?? 'unknown'
  return `${MCP_OUTDATED_CAUSE} This ${who} (${recLabel}) is older than this Projects API supports (minimum ${minLabel}). ${MCP_UPDATE_INSTRUCTION}`
}

/**
 * Parses a combined `x-projects-client` header such as `mcp/0.1.0+cec0cb44`
 * or a plain client name such as `projects-mcp`.
 */
export function parseClientHeader(value: string | null | undefined): {
  name?: string
  version?: string
  revision?: string
} {
  if (typeof value !== 'string') return {}
  const trimmed = value.trim()
  if (!trimmed) return {}
  const match =
    /^([a-zA-Z0-9._@-]+)(?:\/([a-zA-Z0-9._-]+))?(?:\+([a-zA-Z0-9._-]+))?$/.exec(
      trimmed
    )
  if (!match) return {}
  return {
    ...(match[1] ? { name: match[1] } : {}),
    ...(match[2] ? { version: match[2] } : {}),
    ...(match[3] ? { revision: match[3] } : {}),
  }
}

/** Parses a contract header value; anything but a non-negative integer is absent. */
export function parseClientContract(
  value: string | null | undefined
): number | null {
  if (typeof value !== 'string' || !/^\d{1,6}$/.test(value.trim())) return null
  return Number(value.trim())
}

export function evaluateClientCompatibility(
  client: {
    contract: number | null
    name?: string
    revision?: string
  },
  minContract: number = MIN_SUPPORTED_CLIENT_CONTRACT,
  minRevision?: string | null
): ClientCompatibility {
  if (minRevision && client.revision) {
    const cleanRev = client.revision.replace(/-dirty$/, '')
    const cleanMin = minRevision.trim()
    if (
      cleanMin &&
      cleanRev !== 'dev' &&
      !cleanRev.startsWith(cleanMin) &&
      !cleanMin.startsWith(cleanRev)
    ) {
      return {
        status: 'unsupported',
        message: clientOutdatedMessage({
          name: client.name,
          revision: client.revision,
          minimum: cleanMin,
          received: client.revision,
        }),
      }
    }
  }
  if (client.contract === null) {
    return client.revision && minRevision
      ? { status: 'supported' }
      : { status: 'unidentified' }
  }
  if (client.contract >= minContract) return { status: 'supported' }
  return {
    status: 'unsupported',
    message: clientOutdatedMessage({
      name: client.name,
      revision: client.revision,
      contract: client.contract,
      minContract,
    }),
  }
}

/** Headers an agent client sends so the API can verify compatibility. */
export function clientIdentityHeaders(
  identity: ClientIdentity
): Record<string, string> {
  const clientHeader = identity.version
    ? `${identity.name}/${identity.version}+${identity.revision}`
    : identity.name
  return {
    [CLIENT_NAME_HEADER]: clientHeader,
    [CLIENT_REVISION_HEADER]: identity.revision,
    [CLIENT_CONTRACT_HEADER]: String(identity.contract),
  }
}
