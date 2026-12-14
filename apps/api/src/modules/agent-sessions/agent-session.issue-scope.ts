import { startLookups } from './agent-session.repository.js'

/** Resolve the tenant-scoped Project and default Issue state and type for a claim. */
export async function resolveIssueClaimDefaults(
  tenantId: string,
  input: { projectId?: string; projectKey?: string },
) {
  const { project, state, type } = await startLookups(tenantId, input)
  return { project, state, type }
}
