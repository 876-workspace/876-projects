import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { createIssueTransaction } from '../issues/index.js'
import { cycleWindow } from './cycle-cadence.js'

/** Serialize each Team's scheduler runs, including completion and Issue moves. */
export async function scheduleTeamCycles(tenantId: string, teamId: string, now: bigint) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT team_id FROM projects_team_cycle_settings WHERE tenant_id = ${tenantId} AND team_id = ${teamId} FOR UPDATE`
    const settings = await tx.teamCycleSettings.findUnique({ where: { tenantId_teamId: { tenantId, teamId } } })
    if (!settings?.enabled) return
    const issues = createIssueTransaction(tx)
    const cycles = await tx.cycle.findMany({ where: { tenantId, teamId, deletedAt: null }, orderBy: { startsAt: 'asc' } })
    let latest = cycles.at(-1)
    let number = (await tx.cycle.aggregate({ where: { tenantId, teamId }, _max: { number: true } }))._max.number ?? 0
    let upcoming = cycles.filter((cycle) => cycle.startsAt > now).length
    while (upcoming < settings.upcomingCount) {
      const reference = latest
        ? Math.max(Number(latest.endsAt), cycleWindow(Number(latest.startsAt), settings.timezone, settings.startWeekday, settings.durationWeeks, settings.cooldownWeeks).nextStartsAt)
        : Number(now)
      const window = cycleWindow(reference, settings.timezone, settings.startWeekday, settings.durationWeeks, settings.cooldownWeeks)
      // A settings change must not create a cycle before the previous cycle ends.
      if (latest && BigInt(window.startsAt) < latest.endsAt) throw new Error('Cycle cadence overlaps an existing cycle')
      number++
      latest = await tx.cycle.create({ data: { id: generateId('cycle'), tenantId, teamId, number, name: `Cycle ${number}`, startsAt: BigInt(window.startsAt), endsAt: BigInt(window.endsAt), createdAt: now, updatedAt: now } })
      cycles.push(latest)
      if (latest.startsAt > now) upcoming++
    }
    for (let index = 0; index < cycles.length; index++) {
      const cycle = cycles[index]
      if (cycle.completedAt !== null || cycle.endsAt > now) continue
      await tx.$queryRaw`SELECT id FROM projects_issues WHERE tenant_id = ${tenantId} AND team_id = ${teamId} AND cycle_id = ${cycle.id} AND deleted_at IS NULL ORDER BY id FOR UPDATE`
      const members = await tx.issue.findMany({ where: { tenantId, teamId, cycleId: cycle.id, deletedAt: null }, select: { id: true, estimate: true, workflowState: { select: { category: true } } }, orderBy: { id: 'asc' } })
      const next = cycles[index + 1]
      const completed = members.filter((issue) => issue.workflowState.category === 'completed')
      const unfinished = members.filter((issue) => !['completed', 'canceled'].includes(issue.workflowState.category))
      const carriedOver: string[] = []
      if (settings.rollover && next) {
        for (const member of unfinished) {
          const locked = await issues.retrieveIssueForUpdate(tenantId, member.id)
          if (!locked || !locked.workflowStateId || locked.cycleId !== cycle.id || locked.teamId !== teamId) continue
          const state = await tx.workflowState.findUnique({ where: { tenantId_id: { tenantId, id: locked.workflowStateId } }, select: { category: true } })
          if (!state || ['completed', 'canceled'].includes(state.category)) continue
          await issues.updateIssue(member.id, { cycleId: next.id, updatedAt: now })
          await issues.createEvent({ id: generateId('issueEvent'), tenantId, issueId: member.id, type: 'cycle-changed', fromValue: cycle.id, toValue: next.id, createdAt: now })
          carriedOver.push(member.id)
        }
      }
      await tx.cycle.update({ where: { id: cycle.id }, data: { completedAt: now, updatedAt: now, endSnapshot: { scope: members.map((issue) => ({ id: issue.id, estimate: issue.estimate, category: issue.workflowState.category })), completed: completed.map((issue) => issue.id), carriedOver } } })
    }
    const active = cycles.find((cycle) => cycle.startsAt <= now && cycle.endsAt > now && cycle.completedAt === null)
    if (active && settings.autoAddActiveIssues) {
      const candidates = await tx.issue.findMany({ where: { tenantId, teamId, cycleId: null, deletedAt: null, archivedAt: null, workflowState: { is: { category: 'started' } } }, select: { id: true } })
      for (const candidate of candidates) {
        const locked = await issues.retrieveIssueForUpdate(tenantId, candidate.id)
        if (!locked || !locked.workflowStateId || locked.teamId !== teamId || locked.cycleId !== null) continue
        const state = await tx.workflowState.findUnique({ where: { tenantId_id: { tenantId, id: locked.workflowStateId } }, select: { category: true } })
        if (state?.category !== 'started') continue
        await issues.updateIssue(candidate.id, { cycleId: active.id, updatedAt: now })
        await issues.createEvent({ id: generateId('issueEvent'), tenantId, issueId: candidate.id, type: 'cycle-changed', fromValue: null, toValue: active.id, createdAt: now })
      }
    }
  }, { timeout: 60000 })
}

export function listScheduledTeams() {
  return prisma.teamCycleSettings.findMany({ where: { enabled: true }, select: { tenantId: true, teamId: true } })
}
