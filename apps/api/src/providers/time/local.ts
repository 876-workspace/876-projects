import type { TimeProvider } from '@876/projects/providers'
import * as contracts from '@876/projects/host-contracts/time'
import type { Result } from '@876/projects'
import { localFailure as fail, localSuccess as ok } from '../local-result.js'
import { verifyLocalSession } from '../identity/local-auth.js'
import type {
  SerializedTimeEntry,
  SerializedTimesheet,
  ServiceResult,
} from '../../modules/time/index.js'

const service = () => import('../../modules/time/index.js')
type Context = {
  contextService?: string | null
  contextResource?: string | null
  contextId?: string | null
  parentContextResource?: string | null
  parentContextId?: string | null
}
function projectContext(input: Context) {
  if (input.contextService && input.contextService !== 'projects') return null
  if (input.contextResource === 'project' && input.contextId)
    return { projectId: input.contextId, issueId: null }
  if (
    input.contextResource === 'work-item' &&
    input.contextId &&
    input.parentContextResource === 'project' &&
    input.parentContextId
  )
    return { projectId: input.parentContextId, issueId: input.contextId }
  return null
}
function day(seconds: number) {
  return new Date(seconds * 1000).toISOString().slice(0, 10)
}
function date(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new Error('Use a valid YYYY-MM-DD date.')
  const seconds = Date.parse(`${value}T00:00:00Z`) / 1000
  if (!Number.isFinite(seconds) || day(seconds) !== value)
    throw new Error('Use a valid YYYY-MM-DD date.')
  return seconds
}
function entry(org: string, row: SerializedTimeEntry) {
  return contracts.entriesRetrieveDataSchema.parse({
    ...row,
    object: 'time-entry',
    organizationId: org,
    workerId: row.userId,
    workDate: day(row.startedAt),
    source: row.endedAt === null ? 'timer' : 'manual',
    contextService: 'projects',
    contextResource: row.issueId ? 'work-item' : 'project',
    contextId: row.issueId ?? row.projectId,
    parentContextResource: row.issueId ? 'project' : null,
    parentContextId: row.issueId ? row.projectId : null,
    createdBy: row.createdBy ?? row.userId,
  })
}
function sheet(org: string, row: SerializedTimesheet) {
  return contracts.timesheetsRetrieveDataSchema.parse({
    ...row,
    object: 'timesheet',
    organizationId: org,
    workerId: row.userId,
    periodStart: day(row.periodStart),
    periodEnd: day(row.periodEnd),
    rejectionReason: row.status === 'rejected' ? row.note : null,
  })
}
async function mapped<A, B>(
  promise: Promise<ServiceResult<A>>,
  transform: (data: A) => B
): Promise<Result<B>> {
  const result = await promise
  return result.error
    ? { data: null, error: result.error }
    : ok(transform(result.data))
}
function page<T extends { id: string }>(
  rows: T[],
  filter: { limit?: number; startingAfter?: string; endingBefore?: string } = {}
) {
  const start = filter.startingAfter
    ? rows.findIndex((row) => row.id === filter.startingAfter) + 1
    : 0
  const end = filter.endingBefore
    ? rows.findIndex((row) => row.id === filter.endingBefore)
    : rows.length
  const limit = Math.max(1, Math.min(100, filter.limit ?? 100))
  const data = rows.slice(start, Math.max(start, end)).slice(0, limit)
  return {
    object: 'list' as const,
    data,
    hasMore: start + data.length < end,
    url: '/local/time',
  }
}
const unsupportedContext = () =>
  fail(
    'time/local-unavailable',
    'Local time requires a project context, or a work-item context with a parent project.'
  )

export const timeLocal: TimeProvider = {
  kind: 'local',
  enabled: true,
  createClient(context) {
    async function run<R extends Result<unknown>>(
      org: string,
      worker: string | undefined,
      operation: (
        actor: string,
        api: Awaited<ReturnType<typeof service>>
      ) => Promise<R>
    ): Promise<R | ReturnType<typeof fail>> {
      const session = context.accessToken
        ? await verifyLocalSession(context.accessToken)
        : null
      const actor = session?.userId ?? context.actorUserId
      if (
        !actor ||
        (session &&
          (session.organizationId !== org || (worker && worker !== actor)))
      )
        return fail('time/access-denied')
      if (context.accessToken && !session) return fail('time/access-denied')
      try {
        return await operation(worker ?? actor, await service())
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === 'Use a valid YYYY-MM-DD date.'
        )
          return fail('time/invalid-request', error.message)
        throw error
      }
    }
    return {
      entries: {
        list: (org, filter = {}) =>
          run(org, filter.workerId, async (actor, api) => {
            if (filter.contextService && filter.contextService !== 'projects')
              return unsupportedContext()
            return mapped(
              api.listTimeEntries(org, {
                userId: actor,
                from: filter.from ? date(filter.from) : undefined,
                to: filter.to ? date(filter.to) + 86399 : undefined,
                approvalStatus: filter.approvalStatus,
              }),
              (rows) =>
                page(
                  rows
                    .map((row) => entry(org, row))
                    .filter(
                      (row) =>
                        (!filter.contextResource ||
                          row.contextResource === filter.contextResource) &&
                        (!filter.contextId ||
                          row.contextId === filter.contextId) &&
                        (!filter.parentContextId ||
                          row.parentContextId === filter.parentContextId) &&
                        (!filter.timesheetId ||
                          row.timesheetId === filter.timesheetId) &&
                        (filter.running === undefined ||
                          (row.endedAt === null) === filter.running)
                    ),
                  filter
                )
            )
          }),
        retrieve: (org, id) =>
          run(org, undefined, async (actor, api) => {
            const result = await api.retrieveTimeEntry(org, id)
            if (result.error) return { data: null, error: result.error }
            return result.data.userId === actor
              ? ok(entry(org, result.data))
              : fail('time/access-denied')
          }),
        create: (org, input) =>
          run(org, input.workerId, async (actor, api) => {
            if (input.source && input.source !== 'manual')
              return fail(
                'time/local-unavailable',
                'Only manual entries and timer operations are available in local mode.'
              )
            const target = projectContext(input)
            if (!target) return unsupportedContext()
            const startedAt =
              input.startedAt ??
              (input.workDate ? date(input.workDate) : undefined)
            const endedAt =
              input.endedAt ??
              (startedAt !== undefined && input.durationMinutes !== undefined
                ? startedAt + input.durationMinutes * 60
                : undefined)
            const parsed = api.createTimeEntryBodySchema.safeParse({
              ...target,
              userId: actor,
              startedAt,
              endedAt,
              durationMinutes: input.durationMinutes,
              note: input.note,
            })
            return parsed.success
              ? mapped(api.createTimeEntry(org, parsed.data), (row) =>
                  entry(org, row)
                )
              : fail('time/invalid-request')
          }),
        update: (org, id, input) =>
          run(org, undefined, async (actor, api) => {
            if (input.workDate !== undefined)
              return fail(
                'time/local-unavailable',
                'Change startedAt to change a local entry work date.'
              )
            let target = {}
            if (
              [
                'contextService',
                'contextResource',
                'contextId',
                'parentContextResource',
                'parentContextId',
              ].some((key) => key in input)
            ) {
              const resolved = projectContext(input)
              if (!resolved) return unsupportedContext()
              target = resolved
            }
            const parsed = api.updateTimeEntryBodySchema.safeParse({
              ...target,
              userId: actor,
              startedAt: input.startedAt,
              endedAt: input.endedAt,
              durationMinutes: input.durationMinutes,
              note: input.note,
            })
            return parsed.success
              ? mapped(api.updateTimeEntry(org, id, parsed.data), (row) =>
                  entry(org, row)
                )
              : fail('time/invalid-request')
          }),
        delete: (org, id, input) =>
          run(org, undefined, async (actor, api) => {
            if (input?.deletionReason)
              return fail(
                'time/local-unavailable',
                'Deletion reasons are not available in local mode.'
              )
            return mapped(api.removeTimeEntry(org, id, actor), (row) => ({
              ...row,
              object: 'time-entry' as const,
            }))
          }),
      },
      timers: {
        retrieve: (org, input) =>
          run(org, input?.workerId, (actor, api) =>
            mapped(api.currentTimer(org, actor), (row) =>
              row ? entry(org, row) : null
            )
          ),
        start: (org, input = {}) =>
          run(org, input.workerId, async (actor, api) => {
            const target = projectContext(input)
            if (!target) return unsupportedContext()
            return mapped(
              api.startTimer(org, {
                ...target,
                userId: actor,
                note: input.note,
              }),
              (rows) => ({
                started: entry(org, rows.started),
                stopped: rows.stopped ? entry(org, rows.stopped) : null,
              })
            )
          }),
        stop: (org, input) =>
          run(org, input?.workerId, (actor, api) =>
            mapped(api.stopTimer(org, { userId: actor }), (row) =>
              entry(org, row)
            )
          ),
        discard: (org, input) =>
          run(org, input?.workerId, async (actor, api) => {
            const current = await api.currentTimer(org, actor)
            if (current.error) return { data: null, error: current.error }
            if (!current.data) return fail('time/timer-not-found')
            return mapped(
              api.removeTimeEntry(org, current.data.id, actor),
              (row) => ({ ...row, object: 'time-entry' as const })
            )
          }),
      },
      timesheets: {
        list: (org, filter = {}) =>
          run(org, filter.workerId, (actor, api) =>
            mapped(
              api.listTimesheets(org, { userId: actor, status: filter.status }),
              (rows) =>
                page(
                  rows.map((row) => sheet(org, row)),
                  filter
                )
            )
          ),
        retrieve: (org, id) =>
          run(org, undefined, async (actor, api) => {
            const result = await api.retrieveTimesheet(org, id)
            if (result.error) return { data: null, error: result.error }
            return result.data.userId === actor
              ? ok(sheet(org, result.data))
              : fail('time/access-denied')
          }),
        create: (org, input) =>
          run(org, input.workerId, async (actor, api) => {
            const parsed = api.createTimesheetBodySchema.safeParse({
              userId: actor,
              periodStart: date(input.periodStart),
              periodEnd: date(input.periodEnd) + 86399,
              note: input.note,
            })
            return parsed.success
              ? mapped(api.createTimesheet(org, parsed.data), (row) =>
                  sheet(org, row)
                )
              : fail('time/invalid-request')
          }),
        submit: (org, id, input) =>
          run(org, undefined, (actor, api) =>
            input?.note || input?.rejectionReason
              ? Promise.resolve(fail('time/local-unavailable'))
              : mapped(api.submitTimesheet(org, id, { userId: actor }), (row) =>
                  sheet(org, row)
                )
          ),
        recall: (org, id, input) =>
          run(org, undefined, (actor, api) =>
            input?.note || input?.rejectionReason
              ? Promise.resolve(fail('time/local-unavailable'))
              : mapped(api.recallTimesheet(org, id, { userId: actor }), (row) =>
                  sheet(org, row)
                )
          ),
        approve: (org, id, input) =>
          run(org, undefined, (actor, api) =>
            mapped(
              api.approveTimesheet(org, id, {
                decidedBy: actor,
                note: input?.note,
              }),
              (row) => sheet(org, row)
            )
          ),
        reject: (org, id, input) =>
          run(org, undefined, async (actor, api) => {
            const parsed = api.rejectTimesheetBodySchema.safeParse({
              decidedBy: actor,
              note: input?.rejectionReason ?? input?.note,
            })
            return parsed.success
              ? mapped(api.rejectTimesheet(org, id, parsed.data), (row) =>
                  sheet(org, row)
                )
              : fail('time/invalid-request')
          }),
      },
      timesheetEvents: {
        list: (org, id) =>
          run(org, undefined, async (actor, api) => {
            const current = await api.retrieveTimesheet(org, id)
            if (current.error) return { data: null, error: current.error }
            if (current.data.userId !== actor) return fail('time/access-denied')
            return mapped(api.listTimesheetEvents(org, id), (rows) => ({
              object: 'list' as const,
              hasMore: false,
              url: '/local/time/events',
              data: rows.map((row) =>
                contracts.timesheetEventsListDataDataItemProjectionSchema.parse(
                  {
                    ...row,
                    object: 'timesheet-event',
                    organizationId: org,
                    fromStatus: row.from,
                    toStatus: row.to,
                  }
                )
              ),
            }))
          }),
      },
      summaries: {
        retrieve: (org, filter) =>
          run(org, filter.workerId, async (actor, api) => {
            if (filter.contextService && filter.contextService !== 'projects')
              return unsupportedContext()
            const result = await api.listTimeEntries(org, {
              userId: actor,
              from: date(filter.from),
              to: date(filter.to) + 86399,
            })
            if (result.error) return { data: null, error: result.error }
            const rows = result.data
              .map((row) => entry(org, row))
              .filter(
                (row) =>
                  (!filter.contextResource ||
                    row.contextResource === filter.contextResource) &&
                  (!filter.contextId || row.contextId === filter.contextId)
              )
            const group = (key: (row: (typeof rows)[number]) => string) => {
              const sums = new Map<string, number>()
              for (const row of rows)
                sums.set(
                  key(row),
                  (sums.get(key(row)) ?? 0) + (row.durationMinutes ?? 0)
                )
              return [...sums].map(([key, minutes]) => ({ key, minutes }))
            }
            return ok({
              object: 'time-summary' as const,
              from: filter.from,
              to: filter.to,
              totalMinutes: rows.reduce(
                (sum, row) => sum + (row.durationMinutes ?? 0),
                0
              ),
              byWorker: group((row) => row.workerId),
              byDay: group((row) => row.workDate),
              byContext: group((row) => row.contextId ?? ''),
              byStatus: group((row) => row.approvalStatus),
            })
          }),
      },
    }
  },
}
