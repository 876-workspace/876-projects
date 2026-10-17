import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

export async function getGeneratedSection(
  tenantId: string,
  projectId: string,
  sectionId: string
) {
  return prisma.docsSection.findFirst({
    where: { id: sectionId, tenantId, projectId },
    include: { generatedSource: true },
  })
}

export async function refreshSection(
  sectionId: string,
  input: {
    bodyMarkdown: string
    version: number
    sourceFingerprint: string
    verifiedRevision: string | null
    verifiedAt: bigint
    updatedAt: bigint
    generator: string
    generatorVersion: string
    generatedSourceId: string
    tenantId: string
    projectId: string
  }
) {
  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const section = await tx.docsSection.update({
      where: { id: sectionId },
      data: {
        bodyMarkdown: input.bodyMarkdown,
        version: input.version,
        sourceFingerprint: input.sourceFingerprint,
        verifiedRevision: input.verifiedRevision,
        verifiedAt: input.verifiedAt,
        updatedAt: input.updatedAt,
      },
    })
    await tx.docsGeneratedSource.upsert({
      where: { sectionId },
      create: {
        id: input.generatedSourceId,
        tenantId: input.tenantId,
        projectId: input.projectId,
        sectionId,
        generator: input.generator,
        generatorVersion: input.generatorVersion,
        sourceFingerprint: input.sourceFingerprint,
        verifiedSha: input.verifiedRevision,
        lastRefreshedAt: input.verifiedAt,
      },
      update: {
        generator: input.generator,
        generatorVersion: input.generatorVersion,
        sourceFingerprint: input.sourceFingerprint,
        verifiedSha: input.verifiedRevision,
        lastRefreshedAt: input.verifiedAt,
      },
    })
    return section
  })
}
