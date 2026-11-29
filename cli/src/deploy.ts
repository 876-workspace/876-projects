import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type {
  Deployment,
  Release,
  ReleaseDetail,
  ReleaseUnit,
} from '@876/projects'

import type { CliOutput } from './cli.js'
import type { HostEnvironment } from './env.js'
import {
  defaultGit,
  flagValue,
  positionalArgs,
  resolveReleaseContext,
  resolveUnitsByName,
  type ReleaseCommandDeps,
  type ReleaseContext,
  type ShellRunner,
} from './release.js'
import { runScopedTempPrefix } from './run-temp.js'

type DeploymentEnvironment = Deployment['environment']
type DeploymentProvider = Deployment['provider']
type DeploymentStatus = Deployment['status']
type SoftwareEdition = Deployment['edition']

const APP_DISTRIBUTIONS = new Set(['netlify', 'vercel', 'container', 'store'])

const DEPLOY_VALUE_FLAGS = new Set([
  '--env',
  '--version',
  '--override-reason',
  '--edition',
  '--project',
  '--run',
  '--release',
  '--provider',
  '--provider-id',
  '--url',
  '--status',
  '--to',
  '--reason',
])

export type FetchLike = (
  url: string,
  init?: RequestInit
) => Promise<{
  ok: boolean
  status: number
  json: () => Promise<unknown>
  text: () => Promise<string>
}>

export type DeployCommandDeps = ReleaseCommandDeps & {
  fetch?: FetchLike
  sleep?: (ms: number) => Promise<void>
  pollIntervalMs?: number
  pollTimeoutMs?: number
}

const spawnShellRunner: ShellRunner = (command, args, options) =>
  new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env ?? process.env,
      shell: options.shell ?? false,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout?.on('data', (chunk: Buffer | string) => {
      stdout += String(chunk)
    })
    child.stderr?.on('data', (chunk: Buffer | string) => {
      stderr += String(chunk)
    })
    child.on('error', (error) => {
      resolve({ stdout, stderr: error.message, exitCode: 1 })
    })
    child.on('close', (code) => {
      resolve({ stdout, stderr, exitCode: code ?? 1 })
    })
  })

const defaultFetch: FetchLike = (url, init) => fetch(url, init)
const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

function deployUsage(out: CliOutput): number {
  out.log('Usage:')
  out.log(
    '  eight76 deploy <unit> --env staging|production [--prod] [--version <v>] [--override-reason <text>] [--edition <edition>] [--run <runId>] [--project <id|key>]'
  )
  out.log(
    '  eight76 deploy record --release <id> --env staging|production --provider netlify|vercel|other --url <url> --status started|succeeded|failed [--provider-id <id>] [--edition <edition>] [--override-reason <text>] [--project <id|key>]'
  )
  out.log(
    '  eight76 deploy rollback <unit> --env staging|production [--to <version>] --reason <text> [--withdraw] [--project <id|key>]'
  )
  return 2
}

function redactSecret(text: string, secret: string | undefined): string {
  if (!secret) return text
  return text.split(secret).join('[REDACTED]')
}

function deployConfigString(unit: ReleaseUnit, key: string): string | undefined {
  const raw = unit.deployConfig?.[key]
  return typeof raw === 'string' && raw.length > 0 ? raw : undefined
}

function parseEnvironment(raw: string | undefined): DeploymentEnvironment | null {
  if (raw === 'preview' || raw === 'staging' || raw === 'production') return raw
  return null
}

function parseProvider(raw: string | undefined): DeploymentProvider | null {
  if (raw === 'netlify' || raw === 'vercel' || raw === 'other') return raw
  return null
}

function parseStatus(raw: string | undefined): DeploymentStatus | null {
  if (
    raw === 'started' ||
    raw === 'succeeded' ||
    raw === 'failed' ||
    raw === 'rolled-back'
  ) {
    return raw
  }
  return null
}

function parseEdition(raw: string | undefined): SoftwareEdition | null {
  if (raw === 'community' || raw === 'cloud' || raw === 'none') return raw
  return null
}

function defaultEditionForUnit(unit: ReleaseUnit): SoftwareEdition {
  return parseEdition(deployConfigString(unit, 'edition')) ?? 'none'
}

function providerForUnit(unit: ReleaseUnit): DeploymentProvider {
  if (unit.distribution === 'netlify') return 'netlify'
  if (unit.distribution === 'vercel') return 'vercel'
  return 'other'
}

function pickDeployRelease(
  releases: readonly Release[],
  envName: DeploymentEnvironment,
  requestedVersion?: string
): { release: Release } | { error: string } {
  if (requestedVersion) {
    const found = releases.find((r) => r.version === requestedVersion)
    if (!found) {
      return { error: `Release ${requestedVersion} not found.` }
    }
    return { release: found }
  }

  const nonWithdrawn = releases.filter((r) => r.status !== 'withdrawn')
  if (envName === 'production') {
    const released = nonWithdrawn.filter((r) => r.status === 'released')
    if (released.length > 0) return { release: released[0]! }
    if (nonWithdrawn.length > 0) return { release: nonWithdrawn[0]! }
  } else {
    const candidatesOrReleased = nonWithdrawn.filter(
      (r) => r.status === 'candidate' || r.status === 'released'
    )
    if (candidatesOrReleased.length > 0) return { release: candidatesOrReleased[0]! }
    if (nonWithdrawn.length > 0) return { release: nonWithdrawn[0]! }
  }

  return { error: 'No Release found for this unit.' }
}

type ProviderDeployResult =
  | { ok: true; providerDeployId: string | null; url: string | null }
  | { ok: false; message: string }

function parseNetlifyJsonOutput(
  stdout: string
): { providerDeployId: string | null; url: string | null } {
  const candidates = [stdout.trim()]
  const lastBrace = stdout.lastIndexOf('{')
  if (lastBrace > 0) {
    candidates.push(stdout.slice(lastBrace).trim())
  }
  for (const candidate of candidates) {
    if (!candidate.startsWith('{')) continue
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>
      const id =
        typeof parsed.deploy_id === 'string'
          ? parsed.deploy_id
          : typeof parsed.id === 'string'
            ? parsed.id
            : null
      const url =
        typeof parsed.ssl_url === 'string'
          ? parsed.ssl_url
          : typeof parsed.url === 'string'
            ? parsed.url
            : typeof parsed.deploy_url === 'string'
              ? parsed.deploy_url
              : null
      return { providerDeployId: id, url }
    } catch {
      // Try next candidate.
    }
  }
  const urlMatch = /https?:\/\/[^\s"'<>]+/.exec(stdout)
  return { providerDeployId: null, url: urlMatch?.[0] ?? null }
}

function buildNetlifyCommand(
  baseCommand: string,
  environment: DeploymentEnvironment
): string {
  let cmd = baseCommand.trim()
  if (environment === 'production') {
    if (!/(^|\s)--prod(\s|$)/.test(cmd)) cmd = `${cmd} --prod`
  } else {
    cmd = cmd.replace(/(^|\s)--prod(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim()
  }
  if (/\bnetlify\b/.test(cmd) && !/(^|\s)--json(\s|$)/.test(cmd)) {
    cmd = `${cmd} --json`
  }
  return cmd
}

async function runInDetachedWorktree<T>(params: {
  ctx: ReleaseContext
  git: NonNullable<DeployCommandDeps['git']>
  ref: string
  unit: ReleaseUnit
  env?: Record<string, string | undefined>
  fn: (worktreeUnitDir: string) => Promise<T>
}): Promise<T> {
  const tempRoot = fs.mkdtempSync(
    path.join(os.tmpdir(), runScopedTempPrefix('deploy', params.env))
  )
  const worktreeDir = path.join(tempRoot, 'worktree')
  await params.git(
    ['worktree', 'add', '--detach', worktreeDir, params.ref],
    params.ctx.repoRoot
  )
  try {
    const unitDir = params.unit.sourcePath
      ? path.resolve(worktreeDir, params.unit.sourcePath)
      : worktreeDir
    return await params.fn(unitDir)
  } finally {
    await params
      .git(['worktree', 'remove', '--force', worktreeDir], params.ctx.repoRoot)
      .catch(() => {})
    fs.rmSync(tempRoot, { recursive: true, force: true })
  }
}

async function runVercelProviderDeploy(params: {
  ctx: ReleaseContext
  unit: ReleaseUnit
  release: Release
  environment: DeploymentEnvironment
  git: NonNullable<DeployCommandDeps['git']>
  deps: DeployCommandDeps
}): Promise<ProviderDeployResult> {
  const envVars = { ...process.env, ...params.deps.env }
  const token = envVars.VERCEL_TOKEN?.trim()
  if (!token) {
    return { ok: false, message: 'VERCEL_TOKEN is not set.' }
  }

  const ref = params.release.commitSha ?? params.release.tag ?? 'HEAD'
  let commitSha = params.release.commitSha
  if (!commitSha) {
    try {
      commitSha = (await params.git(['rev-parse', ref], params.ctx.repoRoot)).trim()
    } catch (error) {
      return {
        ok: false,
        message: redactSecret(
          error instanceof Error ? error.message : String(error),
          token
        ),
      }
    }
  }

  const configuredApp = deployConfigString(params.unit, 'app')
  const appName = configuredApp ?? params.unit.tagPrefix
  const targetBranch = `refs/heads/release/${appName}`
  try {
    await params.git(
      ['push', 'origin', `+${commitSha}:${targetBranch}`],
      params.ctx.repoRoot
    )
  } catch (error) {
    return {
      ok: false,
      message: redactSecret(
        error instanceof Error ? error.message : String(error),
        token
      ),
    }
  }

  const fetchImpl = params.deps.fetch ?? defaultFetch
  const sleepImpl = params.deps.sleep ?? defaultSleep
  const pollIntervalMs = params.deps.pollIntervalMs ?? 5000
  const pollTimeoutMs = params.deps.pollTimeoutMs ?? 5 * 60 * 1000
  const now = params.deps.now ?? (() => Date.now())
  const deadline = now() + pollTimeoutMs

  const query = new URLSearchParams()
  if (configuredApp) {
    query.set('app', configuredApp)
  }
  query.set('limit', '20')
  const endpoint = `https://api.vercel.com/v6/deployments?${query.toString()}`

  while (true) {
    try {
      const response = await fetchImpl(endpoint, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!response.ok) {
        return {
          ok: false,
          message: `Vercel API returned HTTP ${response.status}`,
        }
      }
      const body = (await response.json()) as {
        deployments?: Array<{
          uid?: string
          id?: string
          url?: string
          state?: string
          readyState?: string
          target?: string | null
          meta?: Record<string, string | undefined>
        }>
      }
      const deployments = body.deployments ?? []
      const match = deployments.find((d) => {
        const shaMatch =
          d.meta?.githubCommitSha === commitSha ||
          d.meta?.gitlabCommitSha === commitSha
        if (shaMatch) return true
        const refMatch = d.meta?.githubCommitRef === `release/${appName}`
        if (refMatch && params.environment === 'production') {
          return d.target === 'production' || d.target === undefined
        }
        return refMatch
      })

      if (match) {
        const state = match.readyState ?? match.state ?? ''
        const id = match.uid ?? match.id ?? null
        const url = match.url
          ? match.url.startsWith('http')
            ? match.url
            : `https://${match.url}`
          : null
        if (state === 'READY') {
          return { ok: true, providerDeployId: id, url }
        }
        if (state === 'ERROR' || state === 'CANCELED') {
          return {
            ok: false,
            message: `Vercel deployment ${id ?? ''} ended with state ${state}`.trim(),
          }
        }
      }
    } catch (error) {
      return {
        ok: false,
        message: redactSecret(
          error instanceof Error ? error.message : String(error),
          token
        ),
      }
    }

    if (now() >= deadline) {
      return { ok: false, message: 'Timed out waiting for Vercel deployment.' }
    }
    await sleepImpl(pollIntervalMs)
  }
}

async function executeProviderDeploy(params: {
  ctx: ReleaseContext
  unit: ReleaseUnit
  release: Release
  environment: DeploymentEnvironment
  git: NonNullable<DeployCommandDeps['git']>
  exec: ShellRunner
  deps: DeployCommandDeps
}): Promise<ProviderDeployResult> {
  const { unit, environment } = params
  if (unit.distribution === 'vercel') {
    return runVercelProviderDeploy(params)
  }

  const baseCommand = deployConfigString(unit, 'command')
  if (!baseCommand) {
    return {
      ok: false,
      message: `No deploy command for ${unit.tagPrefix}; use eight76 deploy record.`,
    }
  }

  const ref = params.release.tag ?? params.release.commitSha ?? 'HEAD'
  const cmd = buildNetlifyCommand(baseCommand, environment)
  const site = deployConfigString(unit, 'site')
  const envVars: Record<string, string | undefined> = {
    ...process.env,
    ...params.deps.env,
    CI: '1',
    ...(site ? { NETLIFY_SITE_ID: site } : {}),
  }

  return runInDetachedWorktree({
    ctx: params.ctx,
    git: params.git,
    ref,
    unit,
    env: envVars,
    fn: async (worktreeUnitDir) => {
      const res = await params.exec(cmd, [], {
        cwd: worktreeUnitDir,
        env: envVars,
        shell: true,
      })
      if (res.exitCode !== 0) {
        const message =
          res.stderr.trim() || res.stdout.trim() || `exit code ${res.exitCode}`
        return { ok: false, message }
      }
      const parsed = parseNetlifyJsonOutput(res.stdout)
      return {
        ok: true,
        providerDeployId: parsed.providerDeployId,
        url: parsed.url,
      }
    },
  })
}

function resolveSmokeUrl(
  unit: ReleaseUnit,
  deployUrl: string | null
): string | null {
  const smoke = deployConfigString(unit, 'smoke')
  if (!smoke) return null
  if (/^https?:\/\//i.test(smoke)) return smoke
  if (!deployUrl) return null
  return `${deployUrl.replace(/\/+$/, '')}/${smoke.replace(/^\/+/, '')}`
}

async function resolveVerificationRunId(
  ctx: ReleaseContext,
  args: string[],
  envVars: Record<string, string | undefined>
): Promise<string | null> {
  const explicit = flagValue(args, '--run') ?? envVars.PROJECTS_RUN_ID
  if (explicit) return explicit
  const executionId = envVars.PROJECTS_EXECUTION_ID
  if (!executionId) return null
  const execution = await ctx.api.projects.delivery.executions.retrieve(
    ctx.api.organizationId,
    executionId
  )
  if (execution.error) return null
  return execution.data.runId
}

async function runSmokeCheck(params: {
  ctx: ReleaseContext
  out: CliOutput
  unit: ReleaseUnit
  environment: DeploymentEnvironment
  deploymentId: string
  deployUrl: string | null
  args: string[]
  deps: DeployCommandDeps
}): Promise<boolean> {
  const smokeUrl = resolveSmokeUrl(params.unit, params.deployUrl)
  if (!smokeUrl) return true

  const fetchImpl = params.deps.fetch ?? defaultFetch
  const now = params.deps.now ?? (() => Date.now())
  const startedAt = now()
  let status = 0
  let passed = false
  let statusLabel = '0'

  try {
    const response = await fetchImpl(smokeUrl, { method: 'GET' })
    status = response.status
    passed = response.ok
    statusLabel = String(status)
  } catch (error) {
    statusLabel = error instanceof Error ? error.message : String(error)
    passed = false
  }

  const ms = Math.max(0, Math.round(now() - startedAt))
  const line = `Smoke check ${smokeUrl}: ${statusLabel} in ${ms} ms (${passed ? 'passed' : 'failed'}).`
  params.out.log(line)

  const envVars = { ...process.env, ...params.deps.env }
  const runId = await resolveVerificationRunId(params.ctx, params.args, envVars)
  if (runId) {
    const verification = await params.ctx.api.projects.delivery.verifications.create(
      params.ctx.api.organizationId,
      runId,
      {
        name: `smoke:${params.unit.tagPrefix}:${params.environment}`,
        kind: 'runtime',
        command: `GET ${smokeUrl}`,
        status: passed ? 'passed' : 'failed',
        summary: line,
        durationMs: ms,
        externalUrl: smokeUrl,
        verifiedAt: now(),
      }
    )
    if (!verification.error) {
      await params.ctx.api.projects.deployments.update(
        params.ctx.api.organizationId,
        params.ctx.projectId,
        params.deploymentId,
        { verificationId: verification.data.id }
      )
    }
  }

  if (!passed) {
    params.out.log(
      `Roll back with: eight76 deploy rollback ${params.unit.tagPrefix} --env ${params.environment} --reason "smoke check failed"`
    )
    return false
  }
  return true
}

function validateProviderPreconditions(
  unit: ReleaseUnit,
  envVars: Record<string, string | undefined>
): string | null {
  if (!APP_DISTRIBUTIONS.has(unit.distribution)) {
    return `Unit ${unit.tagPrefix} has distribution "${unit.distribution}", which is not deployable with eight76 deploy.`
  }
  if (unit.distribution === 'vercel') {
    if (!envVars.VERCEL_TOKEN?.trim()) {
      return 'VERCEL_TOKEN is required for Vercel deployments.'
    }
    return null
  }
  if (!deployConfigString(unit, 'command')) {
    return `No deploy command for ${unit.tagPrefix}; use eight76 deploy record.`
  }
  return null
}

async function handleDeployRecord(
  ctx: ReleaseContext,
  out: CliOutput,
  args: string[],
  deps: DeployCommandDeps
): Promise<number> {
  const releaseId = flagValue(args, '--release')
  const envName = parseEnvironment(flagValue(args, '--env'))
  const provider = parseProvider(flagValue(args, '--provider'))
  const url = flagValue(args, '--url')
  const status = parseStatus(flagValue(args, '--status'))
  const providerDeployId = flagValue(args, '--provider-id')
  const edition = parseEdition(flagValue(args, '--edition')) ?? 'none'
  const overrideReason = flagValue(args, '--override-reason')

  if (!releaseId || !envName || !provider || !url || !status) {
    out.log(
      'Missing or invalid arguments for deploy record (--release, --env, --provider, --url, --status).'
    )
    return 2
  }

  const now = deps.now ?? (() => Date.now())
  const timestamp = now()
  const recorded = await ctx.api.projects.deployments.record(
    ctx.api.organizationId,
    ctx.projectId,
    releaseId,
    {
      environment: envName,
      edition,
      provider,
      providerDeployId: providerDeployId ?? null,
      url,
      status,
      startedAt: timestamp,
      ...(status !== 'started' ? { finishedAt: timestamp } : {}),
      ...(overrideReason ? { overrideReason } : {}),
    }
  )

  if (recorded.error) {
    out.log(recorded.error.message)
    return 1
  }
  const warning = (recorded.data as Deployment & { warning?: string }).warning
  if (warning) {
    out.log(warning)
  }
  out.log(
    `Recorded ${recorded.data.status} deployment ${recorded.data.id} in ${envName} (${provider}): ${url}`
  )
  return 0
}

async function handleDeployRollback(
  ctx: ReleaseContext,
  out: CliOutput,
  args: string[],
  deps: DeployCommandDeps
): Promise<number> {
  const pos = positionalArgs(args.slice(1), DEPLOY_VALUE_FLAGS)
  const unitName = pos[0]
  const envName = parseEnvironment(flagValue(args, '--env'))
  const toVersion = flagValue(args, '--to')
  const reason = flagValue(args, '--reason')
  const withdraw = args.includes('--withdraw')

  if (!unitName || !envName || !reason) {
    out.log(
      'Usage: eight76 deploy rollback <unit> --env staging|production [--to <version>] --reason <text> [--withdraw]'
    )
    return 2
  }

  const unitsRes = await resolveUnitsByName(ctx.api, ctx.projectId, [unitName])
  if ('error' in unitsRes) {
    out.log(unitsRes.error)
    return 1
  }
  const unit = unitsRes.units[0]!

  const envVars = { ...process.env, ...deps.env }
  const preconditionError = validateProviderPreconditions(unit, envVars)
  if (preconditionError) {
    out.log(preconditionError)
    return 1
  }

  const rolledBack = await ctx.api.projects.releaseUnits.rollback(
    ctx.api.organizationId,
    ctx.projectId,
    unit.id,
    {
      environment: envName,
      ...(toVersion ? { toVersion } : {}),
      reason,
      withdraw,
    }
  )
  if (rolledBack.error) {
    out.log(rolledBack.error.message)
    return 1
  }

  const { deployment, fromVersion, toVersion: resolvedTargetVersion, withdrawn } =
    rolledBack.data

  const releasesRes = await ctx.api.projects.releases.list(
    ctx.api.organizationId,
    ctx.projectId,
    { unit: unit.id, limit: 100 }
  )
  if (releasesRes.error) {
    out.log(releasesRes.error.message)
    return 1
  }
  const targetRelease = releasesRes.data.data.find(
    (r) => r.version === resolvedTargetVersion
  )
  if (!targetRelease) {
    out.log(`Rollback target release ${resolvedTargetVersion} not found.`)
    return 1
  }

  const git = deps.git ?? defaultGit
  const exec = deps.exec ?? spawnShellRunner
  const now = deps.now ?? (() => Date.now())

  const providerResult = await executeProviderDeploy({
    ctx,
    unit,
    release: targetRelease,
    environment: envName,
    git,
    exec,
    deps,
  })

  if (!providerResult.ok) {
    await ctx.api.projects.deployments.update(
      ctx.api.organizationId,
      ctx.projectId,
      deployment.id,
      { status: 'failed', finishedAt: now() }
    )
    out.log(
      `Rollback deploy of ${unit.tagPrefix} ${resolvedTargetVersion} to ${envName} failed: ${providerResult.message}`
    )
    return 1
  }

  await ctx.api.projects.deployments.update(
    ctx.api.organizationId,
    ctx.projectId,
    deployment.id,
    {
      status: 'succeeded',
      providerDeployId: providerResult.providerDeployId,
      url: providerResult.url,
      finishedAt: now(),
    }
  )

  const smokeOk = await runSmokeCheck({
    ctx,
    out,
    unit,
    environment: envName,
    deploymentId: deployment.id,
    deployUrl: providerResult.url,
    args,
    deps,
  })
  if (!smokeOk) return 1

  out.log(
    `Rolled back ${unit.tagPrefix} in ${envName} from ${fromVersion} to ${resolvedTargetVersion}. Recorded; ${fromVersion} marked ${withdrawn ? 'withdrawn' : 'rolled back'}.`
  )
  return 0
}

async function handleDeployUnit(
  ctx: ReleaseContext,
  out: CliOutput,
  args: string[],
  deps: DeployCommandDeps
): Promise<number> {
  const pos = positionalArgs(args, DEPLOY_VALUE_FLAGS)
  const unitName = pos[0]
  const envName = parseEnvironment(flagValue(args, '--env'))
  const requestedVersion = flagValue(args, '--version')
  const overrideReason = flagValue(args, '--override-reason')
  const explicitEdition = parseEdition(flagValue(args, '--edition'))

  if (!unitName || !envName) {
    return deployUsage(out)
  }

  if (envName === 'production' && !args.includes('--prod')) {
    out.log('Deploying to production requires --prod.')
    return 1
  }

  const unitsRes = await resolveUnitsByName(ctx.api, ctx.projectId, [unitName])
  if ('error' in unitsRes) {
    out.log(unitsRes.error)
    return 1
  }
  const unit = unitsRes.units[0]!

  const envVars = { ...process.env, ...deps.env }
  const preconditionError = validateProviderPreconditions(unit, envVars)
  if (preconditionError) {
    out.log(preconditionError)
    return 1
  }

  const releasesRes = await ctx.api.projects.releases.list(
    ctx.api.organizationId,
    ctx.projectId,
    { unit: unit.id, limit: 100 }
  )
  if (releasesRes.error) {
    out.log(releasesRes.error.message)
    return 1
  }

  const picked = pickDeployRelease(releasesRes.data.data, envName, requestedVersion)
  if ('error' in picked) {
    out.log(picked.error)
    return 1
  }
  const targetRelease = picked.release

  if (envName === 'production' && targetRelease.status !== 'released') {
    out.log(
      `Only a released Release can be deployed to production. ${unit.tagPrefix} ${targetRelease.version} is ${targetRelease.status}.`
    )
    return 1
  }

  const detailRes = await ctx.api.projects.releases.retrieve(
    ctx.api.organizationId,
    ctx.projectId,
    targetRelease.id
  )
  if (detailRes.error) {
    out.log(detailRes.error.message)
    return 1
  }
  const detail: ReleaseDetail = detailRes.data

  if (envName === 'production') {
    const migrations = detail.artifact?.migrations ?? []
    if (migrations.length > 0) {
      out.log(
        `This release includes ${migrations.length} migrations: ${migrations[0]}${migrations.length > 1 ? ', …' : ''}. Run them before deploying the service.`
      )
    }
  }

  const statusRes = await ctx.api.projects.releaseUnits.status(
    ctx.api.organizationId,
    ctx.projectId,
    unit.id
  )
  const edition = explicitEdition ?? defaultEditionForUnit(unit)
  const currentEntry = !statusRes.error
    ? statusRes.data.current.find(
        (c) =>
          c.environment === envName &&
          (explicitEdition ? c.edition === edition : true)
      )
    : undefined
  const previousVersion = currentEntry?.version ?? 'nothing'
  const previousDeploymentId = currentEntry?.deployment?.id ?? null

  const provider = providerForUnit(unit)
  const now = deps.now ?? (() => Date.now())
  const startedRes = await ctx.api.projects.deployments.record(
    ctx.api.organizationId,
    ctx.projectId,
    targetRelease.id,
    {
      environment: envName,
      edition,
      provider,
      status: 'started',
      replacesDeploymentId: previousDeploymentId,
      startedAt: now(),
      ...(overrideReason ? { overrideReason } : {}),
    }
  )

  if (startedRes.error) {
    out.log(startedRes.error.message)
    return 1
  }
  const warning = (startedRes.data as Deployment & { warning?: string }).warning
  if (warning) {
    out.log(warning)
  }
  const deploymentId = startedRes.data.id

  const git = deps.git ?? defaultGit
  const exec = deps.exec ?? spawnShellRunner
  const providerResult = await executeProviderDeploy({
    ctx,
    unit,
    release: targetRelease,
    environment: envName,
    git,
    exec,
    deps,
  })

  if (!providerResult.ok) {
    await ctx.api.projects.deployments.update(
      ctx.api.organizationId,
      ctx.projectId,
      deploymentId,
      { status: 'failed', finishedAt: now() }
    )
    out.log(
      `Deploy of ${unit.tagPrefix} ${targetRelease.version} to ${envName} failed: ${providerResult.message}. Recorded as failed; ${envName} still runs ${previousVersion}.`
    )
    return 1
  }

  const updated = await ctx.api.projects.deployments.update(
    ctx.api.organizationId,
    ctx.projectId,
    deploymentId,
    {
      status: 'succeeded',
      providerDeployId: providerResult.providerDeployId,
      url: providerResult.url,
      finishedAt: now(),
    }
  )
  if (updated.error) {
    out.log(updated.error.message)
    return 1
  }

  const smokeOk = await runSmokeCheck({
    ctx,
    out,
    unit,
    environment: envName,
    deploymentId,
    deployUrl: providerResult.url,
    args,
    deps,
  })
  if (!smokeOk) return 1

  out.log(
    `Deployed ${unit.tagPrefix} ${targetRelease.version} to ${envName} (${provider}): ${providerResult.url ?? '(no url)'}`
  )
  return 0
}

export async function commandDeploy(
  env: HostEnvironment,
  out: CliOutput,
  args: string[],
  deps: DeployCommandDeps = {}
): Promise<number> {
  if (args.length === 0 || args[0] === '--help' || args[0] === '-h') {
    return deployUsage(out)
  }

  const git = deps.git ?? defaultGit
  const ctxRes = await resolveReleaseContext({ env, args, deps, git })
  if ('error' in ctxRes) {
    out.log(ctxRes.error)
    return 1
  }

  const sub = args[0]
  if (sub === 'record') {
    return handleDeployRecord(ctxRes.context, out, args, deps)
  }
  if (sub === 'rollback') {
    return handleDeployRollback(ctxRes.context, out, args, deps)
  }
  return handleDeployUnit(ctxRes.context, out, args, deps)
}
