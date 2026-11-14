import { prisma } from '../../db/index.js'

/**
 * M18 post-merge reconciliation reads/writes. Draft verification compares
 * draft snapshots against live section versions; fingerprint verification
 * moves stored binding fingerprints to merge-observed values.
 */
export async function listDraftsForRun(
  tenantId: string,
  projectId: string,
  runId: string
) {
  return prisma.docsRevision.findMany({
    where: { tenantId, projectId, runId, state: 'draft', awaitingApproval: false },
    include: {
      sections: true,
      page: { include: { sections: true } },
    },
    orderBy: { createdAt: 'asc' },
  })
}

export async function updateBindingFingerprint(
  bindingId: string,
  input: {
    contractFingerprint: string | null
    fingerprintType: string | null
    fingerprintSource: string | null
  }
) {
  return prisma.softwareBinding.update({
    where: { id: bindingId },
    data: {
      contractFingerprint: input.contractFingerprint,
      fingerprintType: input.fingerprintType,
      fingerprintSource: input.fingerprintSource,
    },
  })
}

export async function listRunEntityIds(tenantId: string, runId: string) {
  const links = await prisma.softwareEntityLink.findMany({
    where: { tenantId, subjectType: 'run', subjectId: runId },
    select: { entityId: true },
  })
  return [...new Set(links.map((link) => link.entityId))]
}
