import { prisma } from '../../db/index.js'

export async function findSession(tenantId: string, id: string) {
  return prisma.harnessSession.findFirst({
    where: { tenantId, id },
    select: {
      id: true,
      projectId: true,
      parentSessionId: true,
      sourceRef: true,
      userId: true,
      harnessKey: true,
      harnessVersion: true,
    },
  })
}

export async function findRun(tenantId: string, id: string) {
  return prisma.implementationRun.findFirst({
    where: { tenantId, id },
    select: {
      id: true,
      projectId: true,
      issueId: true,
      harnessSessionId: true,
    },
  })
}

export async function findExecution(tenantId: string, id: string) {
  return prisma.agentExecution.findFirst({
    where: { tenantId, id },
    select: { id: true, runId: true, harnessSessionId: true, modelKey: true },
  })
}

export async function findExecutionBySourceRef(
  tenantId: string,
  sourceRef: string
) {
  return prisma.agentExecution.findFirst({
    where: { tenantId, sourceRef },
    select: {
      id: true,
      runId: true,
      harnessSessionId: true,
      sourceRef: true,
      startedAt: true,
      finishedAt: true,
    },
  })
}

export async function findSessionBySourceRef(
  tenantId: string,
  sourceRef: string
) {
  return prisma.harnessSession.findFirst({
    where: { tenantId, sourceRef },
    select: { id: true, parentSessionId: true, sourceRef: true },
  })
}

export async function listUnlinkedTranscriptsForSession(
  tenantId: string,
  harnessSessionId: string
) {
  return prisma.agentTranscript.findMany({
    where: { tenantId, harnessSessionId, executionId: null },
    select: {
      id: true,
      scope: true,
      sourceSessionRef: true,
      runId: true,
      startedAt: true,
      endedAt: true,
    },
    orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
  })
}

export async function listUnlinkedTracesForSession(
  tenantId: string,
  harnessSessionId: string
) {
  return prisma.agentTraceArtifact.findMany({
    where: { tenantId, harnessSessionId, executionId: null },
    select: {
      id: true,
      runId: true,
      startedAt: true,
      endedAt: true,
    },
    orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
  })
}

export async function findPolicy(projectId: string) {
  return prisma.projectDevelopmentPolicy.findUnique({
    where: { projectId },
  })
}

export async function findTranscript(
  tenantId: string,
  harnessSessionId: string,
  captureKey: string
) {
  return prisma.agentTranscript.findFirst({
    where: { tenantId, harnessSessionId, captureKey },
  })
}

export async function findTranscriptById(tenantId: string, id: string) {
  return prisma.agentTranscript.findFirst({ where: { tenantId, id } })
}

export async function createTranscript(
  data: Parameters<typeof prisma.agentTranscript.create>[0]['data']
) {
  return prisma.agentTranscript.create({ data })
}

export async function upsertTranscriptSegment(input: {
  id: string
  tenantId: string
  transcriptId: string
  runId: string
  executionId: string | null
  startedAt: bigint | null
  endedAt: bigint | null
  timestamp: bigint
}) {
  const identity = {
    tenantId: input.tenantId,
    transcriptId: input.transcriptId,
    runId: input.runId,
  }
  let existing = await prisma.agentTranscriptSegment.findFirst({
    where: { ...identity, executionId: input.executionId },
    select: { id: true, executionId: true, startedAt: true, endedAt: true },
  })
  if (!existing && input.executionId !== null)
    existing = await prisma.agentTranscriptSegment.findFirst({
      where: { ...identity, executionId: null },
      select: { id: true, executionId: true, startedAt: true, endedAt: true },
    })

  const data = {
    executionId: input.executionId ?? existing?.executionId ?? null,
    startedAt:
      input.startedAt === null
        ? (existing?.startedAt ?? null)
        : existing?.startedAt == null
          ? input.startedAt
          : input.startedAt < existing.startedAt
            ? input.startedAt
            : existing.startedAt,
    endedAt:
      input.endedAt === null
        ? (existing?.endedAt ?? null)
        : existing?.endedAt == null
          ? input.endedAt
          : input.endedAt > existing.endedAt
            ? input.endedAt
            : existing.endedAt,
    updatedAt: input.timestamp,
  }
  if (existing)
    return prisma.agentTranscriptSegment.update({
      where: { id: existing.id, tenantId: input.tenantId },
      data,
    })
  return prisma.agentTranscriptSegment.create({
    data: {
      id: input.id,
      tenantId: input.tenantId,
      transcriptId: input.transcriptId,
      runId: input.runId,
      ...data,
      startOffset: null,
      endOffset: null,
      createdAt: input.timestamp,
    },
  })
}

export async function updateTranscript(
  tenantId: string,
  id: string,
  data: Parameters<typeof prisma.agentTranscript.update>[0]['data']
) {
  return prisma.agentTranscript.update({
    where: { id, tenantId },
    data,
  })
}

export async function findTrace(
  tenantId: string,
  harnessSessionId: string,
  captureKey: string
) {
  return prisma.agentTraceArtifact.findFirst({
    where: { tenantId, harnessSessionId, captureKey },
  })
}

export async function findTraceById(tenantId: string, id: string) {
  return prisma.agentTraceArtifact.findFirst({ where: { tenantId, id } })
}

export async function findTranscriptInRun(
  tenantId: string,
  runId: string,
  id: string
) {
  return prisma.agentTranscript.findFirst({
    where: {
      tenantId,
      id,
      OR: [{ runId }, { segments: { some: { tenantId, runId } } }],
    },
    select: {
      fileId: true,
      captureStatus: true,
      redactionStatus: true,
      encoding: true,
      format: true,
      mimeType: true,
    },
  })
}

export async function findTraceInRun(
  tenantId: string,
  runId: string,
  id: string
) {
  return prisma.agentTraceArtifact.findFirst({
    where: { tenantId, runId, id },
    select: {
      fileId: true,
      captureStatus: true,
      redactionStatus: true,
      encoding: true,
      format: true,
    },
  })
}

export async function createTrace(
  data: Parameters<typeof prisma.agentTraceArtifact.create>[0]['data']
) {
  return prisma.agentTraceArtifact.create({ data })
}

export async function updateTrace(
  tenantId: string,
  id: string,
  data: Parameters<typeof prisma.agentTraceArtifact.update>[0]['data']
) {
  return prisma.agentTraceArtifact.update({ where: { id, tenantId }, data })
}

export async function listTranscriptsForRun(
  tenantId: string,
  runId: string,
  limit: number
) {
  return prisma.agentTranscript.findMany({
    where: {
      tenantId,
      OR: [{ runId }, { segments: { some: { tenantId, runId } } }],
    },
    include: {
      harnessSession: { select: { harnessKey: true, harnessVersion: true } },
      execution: { select: { modelKey: true } },
      segments: {
        where: { tenantId, runId },
        select: {
          executionId: true,
          execution: { select: { modelKey: true } },
        },
      },
    },
    orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
    take: limit,
  })
}

export async function listTracesForRun(
  tenantId: string,
  runId: string,
  limit: number
) {
  return prisma.agentTraceArtifact.findMany({
    where: { tenantId, runId },
    include: {
      harnessSession: { select: { harnessKey: true, harnessVersion: true } },
      execution: { select: { modelKey: true } },
    },
    orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
    take: limit,
  })
}

export async function listRetentionTenants() {
  return prisma.tenant.findMany({
    select: { id: true, organizationId: true },
    orderBy: { id: 'asc' },
  })
}

export async function listArtifactRetentionPolicies(tenantId: string) {
  return prisma.projectDevelopmentPolicy.findMany({
    where: { tenantId },
    select: {
      projectId: true,
      transcriptRetentionDays: true,
      traceRetentionDays: true,
    },
    orderBy: { projectId: 'asc' },
  })
}

function expiredArtifactWhere(
  tenantId: string,
  projectId: string,
  cutoff: bigint
) {
  return {
    tenantId,
    fileId: { not: null },
    captureStatus: { in: ['captured', 'incomplete'] },
    AND: [
      {
        OR: [
          { run: { is: { projectId } } },
          { harnessSession: { is: { projectId } } },
        ],
      },
      {
        OR: [
          { capturedAt: { lte: cutoff } },
          { capturedAt: null, createdAt: { lte: cutoff } },
        ],
      },
    ],
  }
}

export async function listExpiredTranscripts(
  tenantId: string,
  projectId: string,
  cutoff: bigint,
  limit: number
) {
  return prisma.agentTranscript.findMany({
    where: expiredArtifactWhere(tenantId, projectId, cutoff),
    select: { id: true, fileId: true },
    orderBy: [{ capturedAt: 'asc' }, { id: 'asc' }],
    take: limit,
  })
}

export async function listExpiredTraces(
  tenantId: string,
  projectId: string,
  cutoff: bigint,
  limit: number
) {
  return prisma.agentTraceArtifact.findMany({
    where: expiredArtifactWhere(tenantId, projectId, cutoff),
    select: { id: true, fileId: true },
    orderBy: [{ capturedAt: 'asc' }, { id: 'asc' }],
    take: limit,
  })
}

export async function expireTranscript(
  tenantId: string,
  id: string,
  timestamp: bigint
) {
  return prisma.agentTranscript.update({
    where: { tenantId, id },
    data: {
      captureStatus: 'expired',
      fileId: null,
      storageUploadSessionId: null,
      failureCode: null,
      updatedAt: timestamp,
    },
  })
}

export async function expireTrace(
  tenantId: string,
  id: string,
  timestamp: bigint
) {
  return prisma.agentTraceArtifact.update({
    where: { tenantId, id },
    data: {
      captureStatus: 'expired',
      fileId: null,
      storageUploadSessionId: null,
      failureCode: null,
      updatedAt: timestamp,
    },
  })
}
