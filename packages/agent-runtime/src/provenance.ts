import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseTrailers } from '@876/live-runtime'

/**
 * Provenance gate v1 (§10.3): every commit carrying an 876-Execution
 * trailer must resolve to an execution of this repo's project that was
 * observed around the commit time. Unstamped commits pass as human work
 * (v1 cannot distinguish them from bypassed agent work — the local
 * guard/canary/reconcile layers own that); infra failures fail closed.
 */
export type ProvenanceConfig = {
  enabled: boolean
  projectId: string
}

export async function readProvenanceConfig(
  repoRoot: string
): Promise<ProvenanceConfig | null> {
  try {
    const raw = await readFile(
      join(repoRoot, '.876', 'provenance.json'),
      'utf8'
    )
    const parsed = JSON.parse(raw) as Partial<ProvenanceConfig>
    if (
      typeof parsed.enabled !== 'boolean' ||
      typeof parsed.projectId !== 'string' ||
      !parsed.projectId
    )
      return null
    return { enabled: parsed.enabled, projectId: parsed.projectId }
  } catch {
    return null
  }
}

export type RangeCommit = {
  sha: string
  committedAt: number
  subject: string
  trailers: { executionId: string; admission: string | null } | null
}

export type GitExec = (args: string[], options: { cwd: string }) => string

const defaultGitExec: GitExec = (args, options) =>
  execFileSync('git', args, {
    cwd: options.cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })

export async function listRangeCommits(
  repoRoot: string,
  base: string,
  head: string,
  exec: GitExec = defaultGitExec
): Promise<RangeCommit[]> {
  const list = exec(['log', `--format=%H %ct`, `${base}..${head}`], {
    cwd: repoRoot,
  })
  const commits: RangeCommit[] = []
  for (const line of list.split('\n').map((entry) => entry.trim())) {
    if (!line) continue
    const [sha, epoch] = line.split(' ')
    if (!sha || !epoch) continue
    const body = exec(['log', '-1', '--format=%B', sha], { cwd: repoRoot })
    const subject = (body.split('\n')[0] ?? '').trim()
    commits.push({
      sha,
      committedAt: Number(epoch),
      subject,
      trailers: parseTrailers(body),
    })
  }
  return commits
}

export type ProvenanceVerdict = {
  sha: string
  subject: string
  executionId: string | null
  pass: boolean
  reason: string
}

export class ProvenanceInfraError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProvenanceInfraError'
  }
}

type ProvenanceServer = {
  apiUrl: string
  organizationId: string
  secretKey: string
  fetchFn: typeof fetch
}

async function getJson(
  server: ProvenanceServer,
  path: string
): Promise<{ ok: boolean; status: number; data: unknown }> {
  let response: Response
  try {
    response = await server.fetchFn(
      `${server.apiUrl}/v1/organizations/${encodeURIComponent(server.organizationId)}${path}`,
      {
        headers: { authorization: `Bearer ${server.secretKey}` },
        signal: AbortSignal.timeout(15_000),
      }
    )
  } catch (error) {
    throw new ProvenanceInfraError(
      `projects api unreachable: ${error instanceof Error ? error.message : 'unknown'}`
    )
  }
  let body: { data?: unknown } = {}
  try {
    body = (await response.json()) as { data?: unknown }
  } catch {
    throw new ProvenanceInfraError(
      `projects api returned invalid json: ${path}`
    )
  }
  if (response.status >= 500)
    throw new ProvenanceInfraError(
      `projects api unavailable (http ${response.status}): ${path}`
    )
  return { ok: response.ok, status: response.status, data: body.data }
}

/** Activity corroboration window around the commit time (1 h). */
const ACTIVITY_WINDOW_SEC = 3600

async function verifyStampedCommit(
  server: ProvenanceServer,
  projectId: string,
  commit: RangeCommit,
  executionId: string
): Promise<ProvenanceVerdict> {
  const fail = (reason: string): ProvenanceVerdict => ({
    sha: commit.sha,
    subject: commit.subject,
    executionId,
    pass: false,
    reason,
  })
  const pass = (reason: string): ProvenanceVerdict => ({
    sha: commit.sha,
    subject: commit.subject,
    executionId,
    pass: true,
    reason,
  })
  const execution = await getJson(
    server,
    `/delivery/executions/${encodeURIComponent(executionId)}`
  )
  const executionData = execution.data as {
    id?: unknown
    runId?: unknown
  } | null
  if (
    !execution.ok ||
    !executionData ||
    typeof executionData.runId !== 'string'
  )
    return fail('execution-unknown')
  const run = await getJson(
    server,
    `/delivery/runs/${encodeURIComponent(executionData.runId)}`
  )
  const runData = run.data as { projectId?: unknown } | null
  if (!run.ok || !runData || runData.projectId !== projectId)
    return fail('cross-project')
  const observer = await getJson(
    server,
    `/runtime/executions/${encodeURIComponent(executionId)}/observer`
  )
  const observerData = observer.data as { observer?: unknown } | null
  if (!observer.ok || !observerData || observerData.observer == null)
    return fail('never-observed')
  const turns = await getJson(
    server,
    `/runtime/executions/${encodeURIComponent(executionId)}/turns`
  )
  if (!turns.ok || !Array.isArray(turns.data)) return fail('unobserved-window')
  const covered = (turns.data as Array<{ startedAt?: unknown }>).some(
    (turn) =>
      typeof turn.startedAt === 'number' &&
      Math.abs(turn.startedAt - commit.committedAt) <= ACTIVITY_WINDOW_SEC
  )
  if (!covered) return fail('unobserved-window')
  return pass('observed')
}

export type ProvenanceCheckResult = {
  enabled: boolean
  projectId: string | null
  commits: number
  stamped: number
  verdicts: ProvenanceVerdict[]
  pass: boolean
}

export async function checkRangeProvenance(options: {
  repoRoot: string
  base: string
  head: string
  organizationId: string
  apiUrl: string
  secretKey: string
  fetchFn?: typeof fetch
  gitExec?: GitExec
}): Promise<ProvenanceCheckResult> {
  const config = await readProvenanceConfig(options.repoRoot)
  if (!config || !config.enabled)
    return {
      enabled: false,
      projectId: config?.projectId ?? null,
      commits: 0,
      stamped: 0,
      verdicts: [],
      pass: true,
    }
  const server: ProvenanceServer = {
    apiUrl: options.apiUrl.replace(/\/$/, ''),
    organizationId: options.organizationId,
    secretKey: options.secretKey,
    fetchFn: options.fetchFn ?? fetch,
  }
  const commits = await listRangeCommits(
    options.repoRoot,
    options.base,
    options.head,
    options.gitExec
  )
  const verdicts: ProvenanceVerdict[] = []
  for (const commit of commits) {
    if (!commit.trailers) {
      verdicts.push({
        sha: commit.sha,
        subject: commit.subject,
        executionId: null,
        pass: true,
        reason: 'unstamped-human',
      })
      continue
    }
    verdicts.push(
      await verifyStampedCommit(
        server,
        config.projectId,
        commit,
        commit.trailers.executionId
      )
    )
  }
  return {
    enabled: true,
    projectId: config.projectId,
    commits: commits.length,
    stamped: verdicts.filter((verdict) => verdict.executionId !== null).length,
    verdicts,
    pass: verdicts.every((verdict) => verdict.pass),
  }
}
