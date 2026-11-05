import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as automation from '../automation/index.js'
import * as repository from './coordination.repository.js'

export type UpdateCadence = 'off' | 'weekly' | 'biweekly' | 'monthly'

export const CADENCE_VALUES: readonly UpdateCadence[] = [
  'off',
  'weekly',
  'biweekly',
  'monthly',
]

export const CADENCE_INTERVALS_SECONDS: Record<UpdateCadence, number> = {
  off: 0,
  weekly: 7 * 86_400,
  biweekly: 14 * 86_400,
  monthly: 30 * 86_400,
}

export type CadenceDerivedState = {
  cadence: UpdateCadence
  nextUpdateDue: number | null
  updateStale: boolean
}

/**
 * Pure calculation of derived cadence state from cadence setting and latest published update.
 * Never stored.
 */
export function computeCadenceState(
  cadence: string | null | undefined,
  createdAtUnixSec: number,
  latestPublishedAtUnixSec: number | null | undefined,
  nowSec: number = nowUnixSeconds()
): CadenceDerivedState {
  const normCadence = (cadence ?? 'off') as UpdateCadence
  if (
    !normCadence ||
    normCadence === 'off' ||
    !CADENCE_INTERVALS_SECONDS[normCadence]
  ) {
    return {
      cadence: 'off',
      nextUpdateDue: null,
      updateStale: false,
    }
  }

  const interval = CADENCE_INTERVALS_SECONDS[normCadence]
  const base = latestPublishedAtUnixSec ?? createdAtUnixSec
  const nextUpdateDue = base + interval
  const updateStale = nowSec >= nextUpdateDue

  return {
    cadence: normCadence,
    nextUpdateDue,
    updateStale,
  }
}

/**
 * Derives cadence state for a subject by fetching its latest published update.
 */
export async function getSubjectCadenceState(
  tenantId: string,
  subjectType: 'project' | 'initiative',
  subjectId: string,
  cadence: string | null | undefined,
  createdAtUnixSec: number,
  nowSec: number = nowUnixSeconds()
): Promise<CadenceDerivedState> {
  const normCadence = (cadence ?? 'off') as UpdateCadence
  if (!normCadence || normCadence === 'off') {
    return {
      cadence: 'off',
      nextUpdateDue: null,
      updateStale: false,
    }
  }

  const latest = await repository.latestStatusUpdate(
    prisma,
    tenantId,
    subjectType,
    subjectId
  )

  const latestPublishedAt = latest?.publishedAt
    ? Number(latest.publishedAt)
    : null

  return computeCadenceState(
    normCadence,
    createdAtUnixSec,
    latestPublishedAt,
    nowSec
  )
}

/**
 * Derived cadence state for many subjects with one grouped query. Subjects
 * whose cadence is off need no lookup.
 */
export async function getSubjectCadenceStatesMany(
  tenantId: string,
  subjectType: 'project' | 'initiative',
  rows: readonly {
    id: string
    updateCadence?: string | null
    createdAt: bigint | number
  }[],
  nowSec: number = nowUnixSeconds()
): Promise<Map<string, CadenceDerivedState>> {
  const active = rows.filter((row) => (row.updateCadence ?? 'off') !== 'off')
  const latest =
    active.length > 0
      ? await repository.latestPublishedAtMany(
          tenantId,
          subjectType,
          active.map((row) => row.id)
        )
      : new Map<string, number>()
  return new Map(
    rows.map((row) => [
      row.id,
      computeCadenceState(
        row.updateCadence,
        Number(row.createdAt),
        latest.get(row.id) ?? null,
        nowSec
      ),
    ])
  )
}

export type ReminderRunResult = {
  scanned: number
  remindersSent: number
  projectsWithoutLead: number
  initiativesWithoutOwner: number
}

/**
 * Evaluates update due dates across Projects and Initiatives with active cadence.
 * Creates one reminder Notification to the lead or owner when due.
 * Uses Notification.dedupeKey for idempotency across runs.
 * Projects without a lead send nothing and report that count.
 */
export async function processCadenceReminders(
  nowSec: number = nowUnixSeconds()
): Promise<ReminderRunResult> {
  const [projects, initiatives] = await Promise.all([
    prisma.project.findMany({
      where: {
        updateCadence: { in: ['weekly', 'biweekly', 'monthly'] },
        archivedAt: null,
        status: { in: ['planned', 'active'] },
      },
      select: {
        id: true,
        tenantId: true,
        name: true,
        updateCadence: true,
        leadUserId: true,
        createdAt: true,
      },
    }),
    prisma.initiative.findMany({
      where: {
        updateCadence: { in: ['weekly', 'biweekly', 'monthly'] },
        archivedAt: null,
        status: { in: ['proposed', 'planned', 'active'] },
      },
      select: {
        id: true,
        tenantId: true,
        name: true,
        updateCadence: true,
        ownerUserId: true,
        createdAt: true,
      },
    }),
  ])

  let scanned = 0
  let remindersSent = 0
  let projectsWithoutLead = 0
  let initiativesWithoutOwner = 0

  // 1. Process Projects
  for (const project of projects) {
    scanned++
    if (!project.leadUserId) {
      projectsWithoutLead++
      continue
    }

    const state = await getSubjectCadenceState(
      project.tenantId,
      'project',
      project.id,
      project.updateCadence,
      Number(project.createdAt),
      nowSec
    )

    if (
      state.updateStale &&
      state.nextUpdateDue &&
      (await automation.isNotificationEnabled(
        project.tenantId,
        project.leadUserId,
        'update_reminder'
      ))
    ) {
      const dedupeKey = `update-reminder:project:${project.id}:${state.nextUpdateDue}`
      try {
        await prisma.notification.create({
          data: {
            id: generateId('notification'),
            tenantId: project.tenantId,
            userId: project.leadUserId,
            kind: 'update_reminder',
            title: `Status update due for ${project.name}`,
            subjectType: 'project',
            subjectId: project.id,
            dedupeKey,
            createdAt: toDbUnixSeconds(nowSec),
          },
        })
        remindersSent++
      } catch (error) {
        if (!repository.isUniqueViolation(error)) {
          throw error
        }
      }
    }
  }

  // 2. Process Initiatives
  for (const initiative of initiatives) {
    scanned++
    if (!initiative.ownerUserId) {
      initiativesWithoutOwner++
      continue
    }

    const state = await getSubjectCadenceState(
      initiative.tenantId,
      'initiative',
      initiative.id,
      initiative.updateCadence,
      Number(initiative.createdAt),
      nowSec
    )

    if (
      state.updateStale &&
      state.nextUpdateDue &&
      (await automation.isNotificationEnabled(
        initiative.tenantId,
        initiative.ownerUserId,
        'update_reminder'
      ))
    ) {
      const dedupeKey = `update-reminder:initiative:${initiative.id}:${state.nextUpdateDue}`
      try {
        await prisma.notification.create({
          data: {
            id: generateId('notification'),
            tenantId: initiative.tenantId,
            userId: initiative.ownerUserId,
            kind: 'update_reminder',
            title: `Status update due for ${initiative.name}`,
            subjectType: 'initiative',
            subjectId: initiative.id,
            dedupeKey,
            createdAt: toDbUnixSeconds(nowSec),
          },
        })
        remindersSent++
      } catch (error) {
        if (!repository.isUniqueViolation(error)) {
          throw error
        }
      }
    }
  }

  return {
    scanned,
    remindersSent,
    projectsWithoutLead,
    initiativesWithoutOwner,
  }
}
