import { prisma } from '../../db/index.js'
import type {
  AiHarnessRouteRow,
  AiHarnessRow,
  AiModelRow,
  AiProviderRow,
  AiRouteRow,
} from './ai-catalog.serializers.js'

export async function listProviders(): Promise<AiProviderRow[]> {
  const rows = await prisma.aiProvider.findMany({
    orderBy: [{ key: 'asc' }],
  })
  return rows as AiProviderRow[]
}

export async function listHarnesses(): Promise<AiHarnessRow[]> {
  const rows = await prisma.aiHarness.findMany({
    orderBy: [{ key: 'asc' }],
  })
  return rows as AiHarnessRow[]
}

export async function listModels(): Promise<AiModelRow[]> {
  const rows = await prisma.aiModel.findMany({
    orderBy: [{ key: 'asc' }],
  })
  return rows as AiModelRow[]
}

export async function listRoutes(): Promise<AiRouteRow[]> {
  const rows = await prisma.aiRoute.findMany({
    orderBy: [{ key: 'asc' }],
  })
  return rows as AiRouteRow[]
}

export async function listHarnessRoutes(): Promise<AiHarnessRouteRow[]> {
  const rows = await prisma.aiHarnessRoute.findMany({
    orderBy: [{ harnessKey: 'asc' }, { routeKey: 'asc' }],
  })
  return rows as AiHarnessRouteRow[]
}

export async function findProvider(key: string): Promise<AiProviderRow | null> {
  const row = await prisma.aiProvider.findFirst({ where: { key } })
  return row as AiProviderRow | null
}

export async function findHarness(key: string): Promise<AiHarnessRow | null> {
  const row = await prisma.aiHarness.findFirst({ where: { key } })
  return row as AiHarnessRow | null
}

export async function findModel(key: string): Promise<AiModelRow | null> {
  const row = await prisma.aiModel.findFirst({ where: { key } })
  return row as AiModelRow | null
}

export async function findRoute(key: string): Promise<AiRouteRow | null> {
  const row = await prisma.aiRoute.findFirst({ where: { key } })
  return row as AiRouteRow | null
}

export async function findHarnessRoute(
  harnessKey: string,
  routeKey: string
): Promise<AiHarnessRouteRow | null> {
  const row = await prisma.aiHarnessRoute.findFirst({
    where: { harnessKey, routeKey },
  })
  return row as AiHarnessRouteRow | null
}
