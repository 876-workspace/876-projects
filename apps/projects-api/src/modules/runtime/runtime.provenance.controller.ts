import type { Request, Response } from 'express'
import { z } from 'zod'
import { harnessCertificationSchema } from '@876/projects/admission'
import { getSessionUserId } from '../../http/session-auth.js'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import {
  resolveEnabledTenant,
  retrieveExecution,
  retrieveRun,
} from '../delivery/index.js'
import { verifyAdmissionSegment } from './runtime.evidence.service.js'
import * as repository from './runtime.evidence.repository.js'

const commitSchema = z.strictObject({
  projectId: z.string().min(1).max(200),
  commitSha: z.string().regex(/^[a-f0-9]{40,64}$/),
  executionId: z.string().min(1).max(200),
  segmentId: z.string().min(1).max(200),
  committedAt: z.number().int().nonnegative(),
})
const attestationSchema = z.strictObject({
  projectId: z.string().min(1).max(200),
  commitSha: z.string().regex(/^[a-f0-9]{40,64}$/),
  reason: z.string().trim().min(10).max(2000),
})

export async function checkCommitProvenance(req: Request, res: Response) {
  const organizationId = String(req.params.organizationId)
  const input = commitSchema.parse(req.body)
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return sendProjectsResult(res, tenant)
  const execution = await retrieveExecution(organizationId, input.executionId)
  if (execution.error) return sendProjectsResult(res, execution)
  const run = await retrieveRun(organizationId, execution.data.runId)
  if (run.error) return sendProjectsResult(res, run)
  const pass =
    run.data.projectId === input.projectId &&
    (await verifyAdmissionSegment(
      tenant.data.id,
      input.executionId,
      input.segmentId,
      input.committedAt
    ))
  if (pass)
    await repository.recordCommitProvenance(
      tenant.data.id,
      input.projectId,
      input.commitSha,
      input.executionId,
      input.segmentId,
      input.committedAt,
      nowUnixSeconds()
    )
  return sendProjectsResult(res, {
    data: { pass, reason: pass ? 'admitted-segment' : 'admission-not-covered' },
    error: null,
  })
}

export async function readCommitAttestation(req: Request, res: Response) {
  const tenant = await resolveEnabledTenant(String(req.params.organizationId))
  if (tenant.error) return sendProjectsResult(res, tenant)
  const input = attestationSchema.omit({ reason: true }).parse(req.query)
  const attestation = await repository.readAttestation(
    tenant.data.id,
    input.projectId,
    input.commitSha
  )
  return sendProjectsResult(res, {
    data: {
      attested: attestation !== null,
      userId: attestation?.userId ?? null,
    },
    error: null,
  })
}

/** User identity comes solely from the verified session guard. */
export async function createCommitAttestation(req: Request, res: Response) {
  const userId = getSessionUserId(res)
  if (!userId) return sendProjectsError(res, 'projects/forbidden')
  const tenant = await resolveEnabledTenant(String(req.params.organizationId))
  if (tenant.error) return sendProjectsResult(res, tenant)
  const input = attestationSchema.parse(req.body)
  const attestation = await repository.attestCommit(
    tenant.data.id,
    input.projectId,
    input.commitSha,
    userId,
    input.reason,
    nowUnixSeconds()
  )
  return sendProjectsResult(
    res,
    { data: { id: attestation.id, userId, attested: true }, error: null },
    201
  )
}

export async function publishHarnessCertification(req: Request, res: Response) {
  const tenant = await resolveEnabledTenant(String(req.params.organizationId))
  if (tenant.error) return sendProjectsResult(res, tenant)
  const input = harnessCertificationSchema.parse(req.body)
  const row = await repository.publishCertification(
    tenant.data.id,
    input,
    nowUnixSeconds()
  )
  return sendProjectsResult(
    res,
    {
      data: {
        id: row.id,
        harnessKey: row.harnessKey,
        exactVersion: row.exactVersion,
        level: input.level,
      },
      error: null,
    },
    201
  )
}
