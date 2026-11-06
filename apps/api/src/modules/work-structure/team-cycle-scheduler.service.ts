import { listScheduledTeams, scheduleTeamCycles } from './team-cycle-scheduler.repository.js'

export async function runTeamCycleScheduler(now = BigInt(Math.floor(Date.now() / 1000))) {
  const teams = await listScheduledTeams()
  for (const team of teams) await scheduleTeamCycles(team.tenantId, team.teamId, now)
  return { teamsProcessed: teams.length }
}
