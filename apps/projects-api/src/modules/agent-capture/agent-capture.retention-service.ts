import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as repository from './agent-capture.repository.js'
import { SOURCE_APP_ID, storage } from './agent-capture.storage.js'

const RETENTION_BATCH_LIMIT = 500

function failureCode(error: unknown) {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code
    if (typeof code === 'string' && /^[a-z0-9/_-]{1,80}$/i.test(code))
      return code
  }
  return 'storage/delete-failed'
}

/**
 * Expire private artifact bytes according to each Project's policy while
 * retaining Projects metadata for audit. This is run by the internal daily
 * retention cron, never by a model-facing tool.
 */
export async function expireAgentArtifacts() {
  const tenants = await repository.listRetentionTenants()
  const summary = {
    projectsScanned: 0,
    artifactsExpired: 0,
    failures: 0,
    morePending: false,
  }
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const nowSeconds = nowUnixSeconds()

  for (const tenant of tenants) {
    const policies = await repository.listArtifactRetentionPolicies(tenant.id)
    for (const policy of policies) {
      summary.projectsScanned += 1
      const candidates: Array<{
        kind: 'transcript' | 'trace'
        id: string
        fileId: string
      }> = []

      if (policy.transcriptRetentionDays !== null) {
        const cutoff = BigInt(
          nowSeconds - policy.transcriptRetentionDays * 24 * 60 * 60
        )
        const rows = await repository.listExpiredTranscripts(
          tenant.id,
          policy.projectId,
          cutoff,
          RETENTION_BATCH_LIMIT
        )
        if (rows.length === RETENTION_BATCH_LIMIT) summary.morePending = true
        candidates.push(
          ...rows.flatMap((row) =>
            row.fileId
              ? [
                  {
                    kind: 'transcript' as const,
                    id: row.id,
                    fileId: row.fileId,
                  },
                ]
              : []
          )
        )
      }

      if (policy.traceRetentionDays !== null) {
        const cutoff = BigInt(
          nowSeconds - policy.traceRetentionDays * 24 * 60 * 60
        )
        const rows = await repository.listExpiredTraces(
          tenant.id,
          policy.projectId,
          cutoff,
          RETENTION_BATCH_LIMIT
        )
        if (rows.length === RETENTION_BATCH_LIMIT) summary.morePending = true
        candidates.push(
          ...rows.flatMap((row) =>
            row.fileId
              ? [
                  {
                    kind: 'trace' as const,
                    id: row.id,
                    fileId: row.fileId,
                  },
                ]
              : []
          )
        )
      }

      for (const candidate of candidates) {
        try {
          const deleted = await storage().files.delete(candidate.fileId, {
            sourceAppId: SOURCE_APP_ID,
            actorOrgId: tenant.organizationId,
          })
          if (
            deleted.error !== null &&
            deleted.error.code !== 'storage/file-not-found'
          ) {
            summary.failures += 1
            console.error('projects.agent_capture.retention_delete_failed', {
              code: deleted.error.code,
              kind: candidate.kind,
            })
            continue
          }

          if (candidate.kind === 'transcript')
            await repository.expireTranscript(
              tenant.id,
              candidate.id,
              timestamp
            )
          else await repository.expireTrace(tenant.id, candidate.id, timestamp)
          summary.artifactsExpired += 1
        } catch (error) {
          summary.failures += 1
          console.error('projects.agent_capture.retention_delete_failed', {
            code: failureCode(error),
            kind: candidate.kind,
          })
        }
      }
    }
  }

  return summary
}
