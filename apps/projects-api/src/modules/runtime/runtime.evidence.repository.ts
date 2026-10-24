import { randomUUID } from 'node:crypto'
import { prisma } from '../../db/index.js'
import {
  runtimeAdmissionEvidenceSchema,
  harnessCertificationSchema,
  type RuntimeAdmissionEvidence,
  type AdmissionVerdict,
  type HarnessCertification,
} from '@876/projects/admission'

export async function readEvidence(tenantId: string, executionId: string) {
  const [latest, bypass, segment] = await Promise.all([
    prisma.runtimeAdmissionEvidence.findFirst({
      where: { tenantId, executionId },
      orderBy: [{ receivedAt: 'desc' }, { revision: 'desc' }],
    }),
    prisma.runtimeAdmissionEvidence.findFirst({
      where: {
        tenantId,
        executionId,
        facts: { path: ['guardBypassDetected'], equals: true },
      },
      select: { id: true },
    }),
    prisma.runtimeAdmissionSegment.findFirst({
      where: { tenantId, executionId, endedAt: null },
      orderBy: { startedAt: 'desc' },
    }),
  ])
  return {
    latest: latest
      ? { ...latest, facts: runtimeAdmissionEvidenceSchema.parse(latest.facts) }
      : null,
    bypass: bypass !== null,
    segment,
  }
}

/** Serialize evidence and segment transitions under the same Execution lock. */
export async function recordEvidence(
  tenantId: string,
  observerId: string,
  facts: RuntimeAdmissionEvidence,
  receivedAt: number,
  verdict: AdmissionVerdict
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${tenantId}), hashtext(${facts.executionId}))`
    const prior = await tx.runtimeAdmissionEvidence.findFirst({
      where: {
        tenantId,
        executionId: facts.executionId,
        observerIncarnation: facts.observerIncarnation,
      },
      orderBy: { revision: 'desc' },
    })
    if (prior && prior.revision >= facts.revision) return false
    const bypass = await tx.runtimeAdmissionEvidence.findFirst({
      where: {
        tenantId,
        executionId: facts.executionId,
        facts: { path: ['guardBypassDetected'], equals: true },
      },
      select: { id: true },
    })
    const stickyBypass = facts.guardBypassDetected || bypass !== null
    const effective = stickyBypass
      ? {
          state: 'repair_required',
          reasonCode: 'guard-bypass-detected',
          level: verdict.level,
        }
      : verdict
    await tx.runtimeAdmissionEvidence.create({
      data: {
        id: `rade_${randomUUID()}`,
        tenantId,
        executionId: facts.executionId,
        observerId,
        observerIncarnation: facts.observerIncarnation,
        revision: facts.revision,
        facts: { ...facts, guardBypassDetected: stickyBypass },
        receivedAt: BigInt(receivedAt),
      },
    })
    const open = await tx.runtimeAdmissionSegment.findFirst({
      where: { tenantId, executionId: facts.executionId, endedAt: null },
    })
    const continuous =
      open &&
      Number(open.coveredUntil) >= receivedAt &&
      open.observerIncarnation === facts.observerIncarnation &&
      open.guardGeneration === facts.guardGeneration &&
      open.state === effective.state &&
      open.level === effective.level &&
      open.reasonCode === effective.reasonCode
    const until = effective.state === 'admitted' ? receivedAt + 20 : receivedAt
    if (continuous) {
      await tx.runtimeAdmissionSegment.update({
        where: { id: open.id },
        data: { coveredUntil: BigInt(until), bypassDetected: stickyBypass },
      })
    } else {
      if (open)
        await tx.runtimeAdmissionSegment.update({
          where: { id: open.id },
          data: {
            endedAt: BigInt(Math.min(receivedAt, Number(open.coveredUntil))),
            coveredUntil: BigInt(
              Math.min(receivedAt, Number(open.coveredUntil))
            ),
            bypassDetected: open.bypassDetected || stickyBypass,
          },
        })
      await tx.runtimeAdmissionSegment.create({
        data: {
          id: `aseg_${randomUUID()}`,
          tenantId,
          executionId: facts.executionId,
          observerIncarnation: facts.observerIncarnation,
          guardGeneration: facts.guardGeneration,
          state: effective.state,
          reasonCode: effective.reasonCode,
          level: effective.level,
          startedAt: BigInt(receivedAt),
          coveredUntil: BigInt(until),
          bypassDetected: stickyBypass,
        },
      })
    }
    return true
  })
}

export async function readCertification(
  tenantId: string,
  harnessKey: string,
  exactVersion: string | null
) {
  if (!exactVersion) return null
  const row = await prisma.runtimeHarnessCertification.findUnique({
    where: {
      tenantId_harnessKey_exactVersion: { tenantId, harnessKey, exactVersion },
    },
  })
  return row ? harnessCertificationSchema.parse(row.record) : null
}

/** Only the platform operator route may publish version certification. */
export async function publishCertification(
  tenantId: string,
  input: HarnessCertification,
  now: number
) {
  return prisma.runtimeHarnessCertification.upsert({
    where: {
      tenantId_harnessKey_exactVersion: {
        tenantId,
        harnessKey: input.harnessKey,
        exactVersion: input.exactVersion,
      },
    },
    create: {
      id: `hcert_${randomUUID()}`,
      tenantId,
      harnessKey: input.harnessKey,
      exactVersion: input.exactVersion,
      record: input,
      publishedAt: BigInt(now),
    },
    update: { record: input, publishedAt: BigInt(now) },
  })
}

export async function credentialIsUsable(
  tenantId: string,
  observerId: string,
  incarnation: string,
  now: number
) {
  return (
    (await prisma.runtimeObserverCredential.count({
      where: {
        tenantId,
        observerInstanceId: observerId,
        id: incarnation,
        revokedAt: null,
        expiresAt: { gt: BigInt(now) },
      },
    })) === 1
  )
}

export async function findSegment(
  tenantId: string,
  executionId: string,
  segmentId: string
) {
  return prisma.runtimeAdmissionSegment.findFirst({
    where: { tenantId, executionId, id: segmentId },
  })
}

export async function readAttestation(
  tenantId: string,
  projectId: string,
  commitSha: string
) {
  return prisma.runtimeCommitAttestation.findUnique({
    where: { tenantId_projectId_commitSha: { tenantId, projectId, commitSha } },
  })
}

export async function attestCommit(
  tenantId: string,
  projectId: string,
  commitSha: string,
  userId: string,
  reason: string,
  now: number
) {
  return prisma.runtimeCommitAttestation.create({
    data: {
      id: `catt_${randomUUID()}`,
      tenantId,
      projectId,
      commitSha,
      userId,
      reason,
      createdAt: BigInt(now),
    },
  })
}

export async function recordCommitProvenance(
  tenantId: string,
  projectId: string,
  commitSha: string,
  executionId: string,
  segmentId: string,
  committedAt: number,
  now: number
) {
  const identity = { tenantId, projectId, commitSha }
  const data = {
    executionId,
    segmentId,
    committedAt: BigInt(committedAt),
    verifiedAt: BigInt(now),
  }
  await prisma.runtimeCommitProvenance.upsert({
    where: { tenantId_projectId_commitSha: identity },
    create: { id: `cprov_${randomUUID()}`, ...identity, ...data },
    update: data,
  })
}
