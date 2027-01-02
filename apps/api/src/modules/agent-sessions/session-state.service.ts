import {
  sanitizeActivityText,
  type MachineSessionStateResult,
  type MachineSessionStates,
  type ReportedSessionState,
} from '@876/projects/contracts'
import { redactSecretsIn } from '@876/projects/secret-shapes'
import { normalizeTodos, todosFingerprint } from '@876/projects/session-states'
import { getError } from '../../http/errors.js'
import { getLogger } from '../../platform/logger.js'
import { toDbUnixSeconds, nowUnixSeconds } from '../../platform/timestamps.js'
import {
  endedWithRun,
  TERMINAL_EXECUTION_STATUS_LIST,
} from '../delivery/delivery.lifecycle.js'
import type { ServiceResult } from '../delivery/delivery.service.js'
import { activityColumns, replaceToolTasks } from './agent-session.service.js'
import * as repository from './session-state.repository.js'

const log = getLogger('agent-sessions')

type Tenant = Extract<Parameters<typeof replaceToolTasks>[3], { error: null }>
type Answer = Omit<MachineSessionStateResult, 'session'>

const CONFIRMED: Answer = { state: 'confirmed' }
const NEEDED: Answer = { state: 'todos-needed' }
const refused = (reason: NonNullable<Answer['reason']>): Answer => ({
  state: 'refused',
  reason,
})

/** The first list whose entries do not give its own fingerprint. */
async function mismatched(sessions: MachineSessionStates['sessions']) {
  for (const [position, { todos }] of sessions.entries())
    if (
      todos?.items &&
      (await todosFingerprint(todos.items)) !== todos.fingerprint
    )
      return position
  return null
}

/** Why nothing of this entry is taken, or null. */
function refusal(
  row: repository.ReportedSessionRow | undefined,
  entry: ReportedSessionState,
  machineId: string
): Answer | null {
  if (!row) return refused('not-found')
  if (row.machineId !== machineId && row.rootMachineId !== machineId)
    return refused('not-on-this-machine')
  // A process that this machine sees running outlives its closed Run.
  const runningHere = entry.process === 'running' && row.machineId === machineId
  if (
    row.finishedAt !== null ||
    row.sessionOutcome !== null ||
    (TERMINAL_EXECUTION_STATUS_LIST as readonly string[]).includes(
      row.status
    ) ||
    (!runningHere && endedWithRun(row.runStatus, row, Date.now()))
  )
    return refused('session-ended')
  return null
}

/** The columns one entry writes besides its list. */
function stateWrite(
  entry: ReportedSessionState,
  todos: boolean,
  timestamp: bigint
): repository.StateWrite {
  const columns = entry.activity
    ? activityColumns({ ...entry.activity, source: 'tool' }, timestamp)
    : null
  // Unusable text stores nothing, so the stored line is not what was seen.
  const usable = columns?.sessionActivityText !== undefined
  return {
    id: entry.session,
    todos,
    confirmActivity: entry.activity === null || usable,
    setActivity: entry.activity === null || usable,
    text: (columns?.sessionActivityText as string | undefined) ?? null,
    kind: (columns?.sessionActivityKind as string | undefined) ?? null,
    source: (columns?.sessionActivitySource as string | undefined) ?? null,
    at: usable ? Number(columns!.sessionActivityAt) : null,
    unreadable: sanitizeActivityText(entry.unreadable, 200),
    model: entry.model ?? null,
    effort: entry.effort ?? null,
  }
}

/** Replaces one list in a transaction of its own; its failure stays its own. */
async function replaceList(
  organizationId: string,
  tenant: Tenant,
  entry: ReportedSessionState,
  timestamp: bigint
): Promise<Answer> {
  const { fingerprint, items } = entry.todos!
  try {
    const { error } = await replaceToolTasks(
      organizationId,
      entry.session,
      {
        tasks: redactSecretsIn(
          normalizeTodos(items!).map(({ key, title, status }) => ({
            nativeKey: key,
            title,
            status,
          }))
        ),
        fingerprint,
        timestamp,
      },
      tenant
    )
    if (!error) return CONFIRMED
    if (error.code === 'agent-sessions/ended') return refused('session-ended')
    if (error.code === 'agent-sessions/not-found') return refused('not-found')
    log.warn({ code: error.code }, 'session-state-list-refused')
  } catch (error) {
    log.warn({ err: error }, 'session-state-list-failed')
  }
  // The machine sends it again.
  return NEEDED
}

/**
 * Takes what a machine reports about its sessions, and answers which of them
 * the server holds the same. The caller has proven the machine.
 */
export async function reportSessionStates(
  organizationId: string,
  tenant: Tenant,
  machineId: string,
  { sessions }: MachineSessionStates
): Promise<
  ServiceResult<{ object: 'list'; data: MachineSessionStateResult[] }>
> {
  const wrong = await mismatched(sessions)
  if (wrong !== null) {
    const param = `sessions.${wrong}.todos.fingerprint`
    const description = 'The items do not give this fingerprint.'
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param,
        message: `Invalid ${param}: ${description}`,
        description,
      }),
    }
  }
  const tenantId = tenant.data.id
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const rows = new Map(
    (
      await repository.listReported(
        tenantId,
        sessions.map((entry) => entry.session)
      )
    ).map((row) => [row.id, row])
  )
  // A machine that was away for a while comes back with the chats it kept.
  const lost = sessions.flatMap(({ session, process }) => {
    const row = rows.get(session)
    return process === 'running' &&
      row?.machineId === machineId &&
      row.finishedAt !== null &&
      row.runtimeStatus === 'lost'
      ? [session]
      : []
  })
  if (lost.length)
    for (const id of await repository.reopenLost(
      tenantId,
      machineId,
      lost,
      timestamp
    ))
      Object.assign(rows.get(id)!, {
        status: 'running',
        finishedAt: null,
        sessionOutcome: null,
        todosFingerprint: null,
        runtimeStatus: 'running',
        heartbeatAt: timestamp,
        runtimeUpdatedAt: timestamp,
      })
  const data: MachineSessionStateResult[] = []
  const writes: repository.StateWrite[] = []
  const running: string[] = []
  for (const entry of sessions) {
    const row = rows.get(entry.session)
    let answer = refusal(row, entry, machineId)
    if (!answer) {
      const same = entry.todos?.fingerprint === row!.todosFingerprint
      answer =
        !entry.todos || same
          ? CONFIRMED
          : entry.todos.items
            ? await replaceList(organizationId, tenant, entry, timestamp)
            : NEEDED
      if (answer.state !== 'refused') {
        writes.push(stateWrite(entry, Boolean(entry.todos) && same, timestamp))
        if (entry.process === 'running') running.push(entry.session)
      }
    }
    data.push({ session: entry.session, ...answer })
  }
  if (writes.length)
    await repository.confirmStates(
      tenantId,
      machineId,
      writes,
      running,
      timestamp
    )
  return { data: { object: 'list', data }, error: null }
}
