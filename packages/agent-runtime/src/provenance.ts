import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  createServiceCredential,
  type ServiceCredential,
} from '@876/core/service-auth/client'
import { parseTrailers } from '@876/live-runtime'

export type ProvenanceConfig = { enabled: boolean; projectId: string }
export type RangeCommit = {
  sha: string
  committedAt: number
  subject: string
  trailers: { executionId: string; admission: string | null } | null
}
export type GitExec = (args: string[], options: { cwd: string }) => string
export type ProvenanceVerdict = {
  sha: string
  subject: string
  executionId: string | null
  pass: boolean
  reason: string
}
export type ProvenanceCheckResult = {
  enabled: boolean
  projectId: string | null
  commits: number
  stamped: number
  verdicts: ProvenanceVerdict[]
  pass: boolean
}

export class ProvenanceInfraError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProvenanceInfraError'
  }
}

function parseConfig(raw: string): ProvenanceConfig {
  const value: unknown = JSON.parse(raw)
  if (
    typeof value !== 'object' ||
    value === null ||
    !('enabled' in value) ||
    typeof value.enabled !== 'boolean' ||
    !('projectId' in value) ||
    typeof value.projectId !== 'string' ||
    !value.projectId
  )
    throw new ProvenanceInfraError(
      'Invalid provenance enrollment configuration'
    )
  return { enabled: value.enabled, projectId: value.projectId }
}

export async function readProvenanceConfig(
  repoRoot: string
): Promise<ProvenanceConfig | null> {
  try {
    return parseConfig(
      await readFile(join(repoRoot, '.876-provenance.json'), 'utf8')
    )
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !('code' in error) ||
      error.code !== 'ENOENT'
    )
      throw error
  }
  // Compatibility with already-installed local v1 enrollment. New installs
  // use a tracked file so deleting ignored runtime state cannot disable CI.
  try {
    return parseConfig(
      await readFile(join(repoRoot, '.876', 'provenance.json'), 'utf8')
    )
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      return null
    throw error
  }
}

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
  return exec(['log', '--format=%H %ct', `${base}..${head}`], { cwd: repoRoot })
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [sha, epoch] = line.trim().split(' ')
      if (!sha || !epoch || !Number.isFinite(Number(epoch)))
        throw new ProvenanceInfraError('Invalid git commit metadata')
      const body = exec(['log', '-1', '--format=%B', sha], { cwd: repoRoot })
      return {
        sha,
        committedAt: Number(epoch),
        subject: (body.split('\n')[0] ?? '').trim(),
        trailers: parseTrailers(body),
      }
    })
}

export async function checkRangeProvenance(options: {
  repoRoot: string
  base: string
  head: string
  organizationId: string
  apiUrl: string
  secretKey: string
  coreApiUrl?: string
  fetchFn?: typeof fetch
  gitExec?: GitExec
  credential?: ServiceCredential
}): Promise<ProvenanceCheckResult> {
  const git = options.gitExec ?? defaultGitExec
  // Enrollment on the protected base is authoritative. A PR cannot disable
  // it by removing or changing its head's configuration.
  let config: ProvenanceConfig | null = null
  let enrolledOnBase = false
  try {
    const names = git(
      ['ls-tree', '--name-only', options.base, '--', '.876-provenance.json'],
      { cwd: options.repoRoot }
    )
    if (names.trim()) {
      config = parseConfig(
        git(['show', `${options.base}:.876-provenance.json`], {
          cwd: options.repoRoot,
        })
      )
      enrolledOnBase = true
    }
  } catch (error) {
    throw new ProvenanceInfraError(
      `Cannot resolve protected-base enrollment: ${error instanceof Error ? error.message : 'unknown'}`
    )
  }
  if (!enrolledOnBase) config = await readProvenanceConfig(options.repoRoot)
  if (!config?.enabled)
    return {
      enabled: false,
      projectId: config?.projectId ?? null,
      commits: 0,
      stamped: 0,
      verdicts: [],
      pass: true,
    }
  const credential =
    options.credential ??
    createServiceCredential({
      secretKey: options.secretKey,
      apiUrl: options.coreApiUrl,
    })
  const fetchFn = options.fetchFn ?? fetch
  async function call(
    path: string,
    body?: Record<string, unknown>
  ): Promise<unknown> {
    const headers = await credential.headersFor('projects')
    if (headers.error || !headers.data)
      throw new ProvenanceInfraError('Projects service credential unavailable')
    const url = `${options.apiUrl.replace(/\/$/, '')}/v1/organizations/${encodeURIComponent(options.organizationId)}${path}`
    let response: Response
    try {
      response = await fetchFn(url, {
        method: body ? 'POST' : 'GET',
        headers: {
          ...headers.data,
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(15_000),
      })
    } catch {
      throw new ProvenanceInfraError('Projects provenance service unreachable')
    }
    if (!response.ok)
      throw new ProvenanceInfraError(
        `Projects provenance service rejected request (HTTP ${response.status})`
      )
    const result: unknown = await response.json()
    if (typeof result !== 'object' || result === null || !('data' in result))
      throw new ProvenanceInfraError('Invalid provenance service response')
    return result.data
  }
  const commits = await listRangeCommits(
    options.repoRoot,
    options.base,
    options.head,
    git
  )
  const verdicts: ProvenanceVerdict[] = []
  for (const commit of commits) {
    const base = {
      sha: commit.sha,
      subject: commit.subject,
      executionId: commit.trailers?.executionId ?? null,
    }
    const attestation = await call(
      `/runtime/provenance/attestations?projectId=${encodeURIComponent(config.projectId)}&commitSha=${encodeURIComponent(commit.sha)}`
    )
    if (
      typeof attestation !== 'object' ||
      attestation === null ||
      !('attested' in attestation) ||
      typeof attestation.attested !== 'boolean'
    )
      throw new ProvenanceInfraError('Invalid human attestation response')
    if (attestation.attested) {
      verdicts.push({ ...base, pass: true, reason: 'human-attested' })
      continue
    }
    if (!commit.trailers) {
      verdicts.push({
        ...base,
        pass: false,
        reason: 'human-attestation-required',
      })
      continue
    }
    if (!commit.trailers.admission?.startsWith('aseg_')) {
      verdicts.push({
        ...base,
        pass: false,
        reason: 'admission-segment-required',
      })
      continue
    }
    const result = await call('/runtime/provenance/check', {
      projectId: config.projectId,
      commitSha: commit.sha,
      executionId: commit.trailers.executionId,
      segmentId: commit.trailers.admission,
      committedAt: commit.committedAt,
    })
    if (
      typeof result !== 'object' ||
      result === null ||
      !('pass' in result) ||
      typeof result.pass !== 'boolean' ||
      !('reason' in result) ||
      typeof result.reason !== 'string'
    )
      throw new ProvenanceInfraError('Invalid admission segment response')
    verdicts.push({ ...base, pass: result.pass, reason: result.reason })
  }
  return {
    enabled: true,
    projectId: config.projectId,
    commits: commits.length,
    stamped: verdicts.filter((v) => v.executionId !== null).length,
    verdicts,
    pass: verdicts.every((v) => v.pass),
  }
}
