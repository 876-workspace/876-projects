import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

export type Tx = Prisma.TransactionClient

export function transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return prisma.$transaction(fn)
}

export function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  )
}

/**
 * Serializes all dependency writes for a single tenant.
 * READ COMMITTED would allow A->B and B->A to commit concurrently without this advisory lock.
 */
export async function lockDependencies(
  tx: Tx,
  tenantId: string
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`project-dependencies:${tenantId}`}))`
}

/**
 * Checks whether adding an edge (projectId blocked by blockedByProjectId) would create a cycle.
 * A cycle occurs if blockedByProjectId already transitively depends on projectId.
 * UNION (not UNION ALL) drops visited nodes, so the walk visits each Project
 * once and terminates on any graph, however deep or diamond-shaped, with no
 * depth cap to pass silently.
 */
export async function wouldCreateCycle(
  tx: Tx,
  tenantId: string,
  projectId: string,
  blockedByProjectId: string
): Promise<boolean> {
  const rows = await tx.$queryRaw<{ found: number }[]>`
    WITH RECURSIVE reach AS (
      SELECT blocked_by_project_id AS id
      FROM projects_project_dependencies
      WHERE tenant_id = ${tenantId} AND project_id = ${blockedByProjectId}
      UNION
      SELECT d.blocked_by_project_id AS id
      FROM projects_project_dependencies d
      JOIN reach ON d.project_id = reach.id
      WHERE d.tenant_id = ${tenantId}
    )
    SELECT 1 AS found FROM reach WHERE id = ${projectId} LIMIT 1
  `
  return rows.length > 0
}

export async function findDependency(
  client: Tx | typeof prisma,
  tenantId: string,
  projectId: string,
  blockedByProjectId: string
) {
  return client.projectDependency.findUnique({
    where: {
      tenantId_projectId_blockedByProjectId: {
        tenantId,
        projectId,
        blockedByProjectId,
      },
    },
    include: {
      blockedByProject: {
        select: {
          id: true,
          key: true,
          name: true,
          slug: true,
          status: true,
          health: true,
        },
      },
      project: {
        select: {
          id: true,
          key: true,
          name: true,
          slug: true,
          status: true,
          health: true,
        },
      },
    },
  })
}

export async function findDependencyById(
  client: Tx | typeof prisma,
  tenantId: string,
  id: string
) {
  return client.projectDependency.findFirst({
    where: {
      tenantId,
      id,
    },
    include: {
      blockedByProject: {
        select: {
          id: true,
          key: true,
          name: true,
          slug: true,
          status: true,
          health: true,
        },
      },
      project: {
        select: {
          id: true,
          key: true,
          name: true,
          slug: true,
          status: true,
          health: true,
        },
      },
    },
  })
}

export async function listDependenciesForProject(
  client: Tx | typeof prisma,
  tenantId: string,
  projectId: string
) {
  const [blockers, blocking] = await Promise.all([
    client.projectDependency.findMany({
      where: { tenantId, projectId },
      include: {
        blockedByProject: {
          select: {
            id: true,
            key: true,
            name: true,
            slug: true,
            status: true,
            health: true,
          },
        },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    }),
    client.projectDependency.findMany({
      where: { tenantId, blockedByProjectId: projectId },
      include: {
        project: {
          select: {
            id: true,
            key: true,
            name: true,
            slug: true,
            status: true,
            health: true,
          },
        },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    }),
  ])

  return { blockers, blocking }
}

export async function insertDependency(
  tx: Tx,
  data: {
    id: string
    tenantId: string
    projectId: string
    blockedByProjectId: string
    createdByUserId?: string | null
    createdAt: bigint
  }
) {
  return tx.projectDependency.create({
    data: {
      id: data.id,
      tenantId: data.tenantId,
      projectId: data.projectId,
      blockedByProjectId: data.blockedByProjectId,
      createdByUserId: data.createdByUserId ?? null,
      createdAt: data.createdAt,
    },
    include: {
      blockedByProject: {
        select: {
          id: true,
          key: true,
          name: true,
          slug: true,
          status: true,
          health: true,
        },
      },
      project: {
        select: {
          id: true,
          key: true,
          name: true,
          slug: true,
          status: true,
          health: true,
        },
      },
    },
  })
}

export async function deleteDependency(tx: Tx, tenantId: string, id: string) {
  return tx.projectDependency.deleteMany({
    where: {
      tenantId,
      id,
    },
  })
}
