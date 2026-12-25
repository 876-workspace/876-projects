import { prisma } from '../../db/index.js'
import type { PrismaWhere } from '../../platform/views/compile.js'

type Choice = { value: string; label: string }
type AgentColumn = 'harnessKey' | 'modelKey' | 'modelProviderKey' | 'routeKey'

/** The catalogue's name of each key; a key it does not know names itself. */
function namesOf(column: AgentColumn, keys: string[]) {
  const args = {
    where: { key: { in: keys } },
    select: { key: true, name: true },
  }
  switch (column) {
    case 'harnessKey':
      return prisma.aiHarness.findMany(args)
    case 'modelKey':
      return prisma.aiModel.findMany(args)
    case 'modelProviderKey':
      return prisma.aiProvider.findMany(args)
    case 'routeKey':
      return prisma.aiRoute.findMany(args)
  }
}

/** The harnesses, models or routes that agents of these Runs used. */
export async function agentChoices(
  tenantId: string,
  run: PrismaWhere,
  column: AgentColumn
): Promise<Choice[]> {
  const used = await prisma.execution.groupBy({
    by: [column],
    where: { tenantId, run, [column]: { not: null } },
  })
  const keys = used.flatMap((row) => row[column] ?? [])
  const names = new Map(
    (await namesOf(column, keys)).map(({ key, name }) => [key, name])
  )
  return keys
    .map((value) => ({ value, label: names.get(value) ?? value }))
    .sort((a, b) => a.label.localeCompare(b.label))
}
