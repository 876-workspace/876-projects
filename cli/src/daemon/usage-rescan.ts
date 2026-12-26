import { randomUUID } from 'node:crypto'

import type { RecordUsageInput, RecordUsageResult } from '@876/projects'
import { totalTokens } from '@876/projects'
import {
  formatNativeRef,
  harnessRefKey,
  parseNativeRef,
} from '@876/projects/agent-lineage'
import type {
  MachineOpenSession,
  MachineSessionsQuery,
} from '@876/projects/contracts'

import { resolveDaemonApi } from './api.js'
import { resolveDelegationApi } from './delegations.js'
import { readMachineCredential } from './machine-monitor.js'
import { USAGE_BATCH } from './usage-capture.js'
import { readSessionUsage, sessionUsageReader } from './usage-sources.js'

const PAGE = 200
const DEFAULT_DAYS = 30
const DAY_SECONDS = 86_400

export type UsageRescanDeps = {
  homeDir: string
  /** One page of this machine's sessions; rejects when the server cannot answer. */
  sessions(query: MachineSessionsQuery): Promise<MachineOpenSession[]>
  trackingEnabled(projectId: string): Promise<boolean>
  record(
    executionId: string,
    body: RecordUsageInput
  ): Promise<RecordUsageResult>
}

export type UsageRescanOptions = {
  since: number
  executionId?: string
  harness?: string
  apply: boolean
  json: boolean
}

export function parseRescanOptions(
  flags: readonly string[],
  now = Math.floor(Date.now() / 1000)
): UsageRescanOptions | null {
  const options: UsageRescanOptions = {
    since: now - DEFAULT_DAYS * DAY_SECONDS,
    apply: false,
    json: false,
  }
  for (let i = 0; i < flags.length; i += 1) {
    const flag = flags[i]!
    if (flag === '--apply') options.apply = true
    else if (flag === '--json') options.json = true
    else {
      const value = flags[(i += 1)]
      if (!value || value.startsWith('--')) return null
      if (flag === '--since') {
        const at = /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(value) : NaN
        if (Number.isNaN(at)) return null
        options.since = Math.floor(at / 1000)
      } else if (flag === '--execution') options.executionId = value
      else if (flag === '--harness') options.harness = value
      else return null
    }
  }
  return options
}

/** The server connection of this machine, or null when it is not enrolled. */
export async function connectUsageRescan(
  homeDir: string
): Promise<UsageRescanDeps | null> {
  const [api, daemon, credential] = await Promise.all([
    resolveDelegationApi(homeDir),
    resolveDaemonApi(homeDir),
    readMachineCredential(homeDir),
  ])
  if (!api || !daemon || !credential) return null
  const { projects, organizationId } = api
  return {
    homeDir,
    async sessions(query) {
      const result = await projects.delivery.machines.openSessions(
        organizationId,
        credential.machineId,
        credential.credential,
        { query }
      )
      if (result.error) throw new Error(result.error.message)
      return result.data
    },
    trackingEnabled: async (projectId) =>
      (await daemon.usageTrackingEnabled?.(projectId)) ?? false,
    async record(executionId, body) {
      const result = await projects.delivery.usage.record(
        organizationId,
        executionId,
        body
      )
      if (result.error) throw new Error(result.error.message)
      return result.data
    },
  }
}

type SessionGroup = {
  harness: string
  nativeSessionId: string
  executions: MachineOpenSession[]
}

type SessionRescan = {
  harness: string
  executionIds: string[]
  status: 'read' | 'file-missing' | 'tracking-off' | 'failed'
  storedTokens: number | null
  fileTokens: number | null
  unreadableLines: number
  result?: Pick<
    RecordUsageResult,
    'inserted' | 'updated' | 'unchanged' | 'conflicts' | 'removed'
  >
  error?: string
}

async function listSessions(
  deps: UsageRescanDeps,
  options: UsageRescanOptions
): Promise<SessionGroup[]> {
  const groups = new Map<string, SessionGroup>()
  let after: string | undefined
  for (;;) {
    const page = await deps.sessions({
      ended: 'true',
      limit: PAGE,
      ...(options.executionId
        ? { executionId: options.executionId }
        : { since: options.since }),
      ...(after ? { after } : {}),
    })
    for (const execution of page) {
      const ref = execution.nativeRef
        ? parseNativeRef(execution.nativeRef)
        : null
      if (!ref || !sessionUsageReader(ref.harness)) continue
      if (
        options.harness &&
        (harnessRefKey(options.harness) ?? options.harness) !== ref.harness
      )
        continue
      const key = formatNativeRef({
        harness: ref.harness,
        nativeSessionId: ref.nativeSessionId,
      })
      const group = groups.get(key)
      if (group) group.executions.push(execution)
      else
        groups.set(key, {
          harness: ref.harness,
          nativeSessionId: ref.nativeSessionId,
          executions: [execution],
        })
    }
    if (page.length < PAGE) return [...groups.values()]
    after = page.at(-1)!.id
  }
}

function sum(values: Iterable<number | null | undefined>): number | null {
  let total: number | null = null
  for (const value of values) if (value != null) total = (total ?? 0) + value
  return total
}

async function rescanSession(
  deps: UsageRescanDeps,
  group: SessionGroup,
  hasOwnExecution: (nativeSessionId: string) => boolean,
  apply: boolean
): Promise<SessionRescan> {
  const { executions } = group
  const report: SessionRescan = {
    harness: group.harness,
    executionIds: executions.map((execution) => execution.id),
    status: 'read',
    storedTokens: sum(executions.map((execution) => execution.usageTokens)),
    fileTokens: null,
    unreadableLines: 0,
  }
  // One session is one set of files, so every project of it must allow the read.
  for (const projectId of new Set(executions.map((row) => row.projectId)))
    if (!projectId || !(await deps.trackingEnabled(projectId)))
      return { ...report, status: 'tracking-off' }

  const reader = sessionUsageReader(group.harness)
  if (!reader) throw new Error(`no usage reader for ${group.harness}`)
  const usage = await readSessionUsage(reader, {
    homeDir: deps.homeDir,
    configDir: null,
    nativeSessionId: group.nativeSessionId,
    state: { session: null },
    final: true,
    hasOwnExecution,
    onSkipped: (count) => {
      report.unreadableLines += count
    },
  })
  if (usage.state === 'failed') throw new Error(usage.reason)
  const ended = executions.filter((execution) => execution.endedAt)
  if (usage.state === 'missing') {
    if (apply)
      for (const execution of ended)
        await deps.record(execution.id, {
          observations: [],
          fileMissing: true,
        })
    return { ...report, status: 'file-missing' }
  }
  report.fileTokens = sum(
    usage.records.map((record) =>
      totalTokens({
        inputTokens: record.inputTokens ?? null,
        outputTokens: record.outputTokens ?? null,
      })
    )
  )
  if (!apply) return report

  // While the session runs, the daemon can store a request that this read did
  // not see. Only a session that has ended is complete here.
  const complete = ended.length === executions.length
  const scan = { id: randomUUID(), nativeSessionId: group.nativeSessionId }
  const result = {
    inserted: 0,
    updated: 0,
    unchanged: 0,
    conflicts: 0,
    removed: 0,
  }
  for (let i = 0; i === 0 || i < usage.records.length; i += USAGE_BATCH) {
    const last = complete && i + USAGE_BATCH >= usage.records.length
    const stored = await deps.record(executions[0]!.id, {
      observations: usage.records.slice(i, i + USAGE_BATCH),
      scan: { ...scan, done: last },
      ...(last ? { final: true } : {}),
      ...(last && usage.harnessTotalTokens !== null
        ? { harnessTotalTokens: usage.harnessTotalTokens }
        : {}),
    })
    for (const key of Object.keys(result) as (keyof typeof result)[])
      result[key] += stored[key]
  }
  return { ...report, result }
}

const count = (value: number | null) =>
  value === null ? 'unknown' : value.toLocaleString('en-US')

const signed = (value: number) =>
  `${value > 0 ? '+' : ''}${value.toLocaleString('en-US')}`

function describe(row: SessionRescan): string {
  const [first, ...others] = row.executionIds
  const name = `${row.harness} ${first}${others.length ? ` and ${others.length} more` : ''}`
  if (row.status === 'failed') return `${name}: failed: ${row.error}`
  if (row.status === 'tracking-off')
    return `${name}: usage tracking is off, not read`
  if (row.status === 'file-missing')
    return `${name}: stored ${count(row.storedTokens)}, no session file on this machine`
  return [
    `${name}: stored ${count(row.storedTokens)}, files ${count(row.fileTokens)}, difference ${signed((row.fileTokens ?? 0) - (row.storedTokens ?? 0))}`,
    ...(row.unreadableLines ? [`${row.unreadableLines} unreadable lines`] : []),
    ...(row.result
      ? [
          `added ${row.result.inserted}, changed ${row.result.updated}, removed ${row.result.removed}${row.result.conflicts ? `, refused ${row.result.conflicts}` : ''}`,
        ]
      : []),
  ].join('; ')
}

/**
 * Reads the stored sessions of this machine again. Without `apply` it only
 * compares; with it the server replaces what earlier reads stored.
 */
export async function runUsageRescan(
  deps: UsageRescanDeps,
  out: { log(message: string): void },
  options: UsageRescanOptions
): Promise<number> {
  const groups = await listSessions(deps, options)
  const own = new Set(groups.map((group) => group.nativeSessionId))
  const rows: SessionRescan[] = []
  for (const group of groups) {
    const row = await rescanSession(
      deps,
      group,
      (id) => own.has(id),
      options.apply
    ).catch((error: unknown): SessionRescan => ({
      harness: group.harness,
      executionIds: group.executions.map((execution) => execution.id),
      status: 'failed',
      storedTokens: null,
      fileTokens: null,
      unreadableLines: 0,
      error: error instanceof Error ? error.message : 'unknown error',
    }))
    rows.push(row)
    if (!options.json) out.log(describe(row))
  }
  const read = rows.filter((row) => row.status === 'read')
  const totals = {
    sessions: rows.length,
    read: read.length,
    failed: rows.filter((row) => row.status === 'failed').length,
    storedTokens: sum(read.map((row) => row.storedTokens)) ?? 0,
    fileTokens: sum(read.map((row) => row.fileTokens)) ?? 0,
  }
  const difference = totals.fileTokens - totals.storedTokens
  if (options.json)
    out.log(
      JSON.stringify(
        {
          applied: options.apply,
          sessions: rows,
          totals: { ...totals, difference },
        },
        null,
        2
      )
    )
  else
    out.log(
      `Total: ${totals.read} of ${totals.sessions} sessions read, stored ${count(totals.storedTokens)}, files ${count(totals.fileTokens)}, difference ${signed(difference)}${totals.failed ? `, ${totals.failed} failed` : ''}.${options.apply ? '' : ' Nothing was sent; add --apply to store it.'}`
    )
  return totals.failed > 0 ? 1 : 0
}
