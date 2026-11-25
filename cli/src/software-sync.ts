import path from 'node:path'

import {
  collectSoftwareCatalog,
  type CollectSoftwareCatalogOutput,
} from '@876/projects'

import {
  resolveDelegationApi,
  type DelegationApi,
} from './daemon/delegations.js'
import type { HostEnvironment } from './env.js'
import {
  defaultGitRunner,
  type CliOutput,
  type GitRunner,
} from './guidance-archive.js'
import { resolveDefaultBranchRef } from './knowledge-sync.js'
import { readProjectManifest } from './project-manifest.js'

export type SoftwareSyncDeps = {
  env: HostEnvironment
  out: CliOutput
  git?: GitRunner
  api?: DelegationApi | null
  cwd?: string
}

export type CollectedSoftwareCatalog = {
  repository: string
  defaultBranch: string
  branchRef: string
  commit: string
  catalog: CollectSoftwareCatalogOutput
}

const MAX_CATALOG_FILES = 4000
const MAX_CONTENT_FILES = 1200
const MAX_FILE_BYTES = 262_144

const IGNORED_PATH_SEGMENT =
  /(?:^|\/)(?:node_modules|\.git|\.next|\.turbo|dist|build|coverage|__fixtures__|__mocks__|generated)(?:\/|$)/

function flagValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag)
  return index >= 0 ? args[index + 1] : undefined
}

function resolveRepoRoot(
  args: string[],
  cwd: string,
  git: GitRunner
): string {
  const repoFlag = flagValue(args, '--repo')
  if (repoFlag) return path.resolve(cwd, repoFlag)
  try {
    return git(['rev-parse', '--show-toplevel'], cwd).trim()
  } catch {
    return cwd
  }
}

function resolveRepositoryIdentifier(
  repoRoot: string,
  git: GitRunner
): string {
  try {
    const remote = git(['remote', 'get-url', 'origin'], repoRoot).trim()
    if (remote.length > 0) return remote
  } catch {
    // Fall back to directory name when origin remote is absent.
  }
  return path.basename(repoRoot)
}

function needsFileContent(filePath: string): boolean {
  if (filePath === 'pnpm-workspace.yaml' || filePath === 'package.json') {
    return true
  }
  if (filePath.endsWith('/package.json')) return true
  if (filePath.endsWith('.prisma')) return true
  if (/(?:^|\/)modules\.ts$/.test(filePath)) return true
  if (/(?:^|\/)(?:__tests__|tests?)\/|(?:\.(?:test|spec)|\.d)\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(filePath)) {
    return false
  }
  return /\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(filePath)
}

function isCatalogRelevantPath(filePath: string): boolean {
  if (IGNORED_PATH_SEGMENT.test(filePath)) return false
  if (filePath === 'pnpm-workspace.yaml' || filePath === 'package.json') {
    return true
  }
  if (filePath.endsWith('/package.json')) return true
  if (filePath.endsWith('.prisma')) return true
  if (/(?:^|\/)modules\.ts$/.test(filePath)) return true
  if (/(?:^|\/)(?:src\/)?app\/(?:.+\/)?(?:page\.(?:tsx|ts|jsx|js)|route\.(?:ts|js))$/.test(filePath)) {
    return true
  }
  return /\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(filePath)
}

function contentPriority(filePath: string): number {
  if (
    filePath === 'pnpm-workspace.yaml' ||
    filePath === 'package.json' ||
    filePath.endsWith('/package.json')
  ) {
    return 0
  }
  if (filePath.endsWith('.prisma') || /(?:^|\/)modules\.ts$/.test(filePath)) {
    return 1
  }
  if (
    /(?:^|\/)[^/]+\.routes\.(?:ts|js)$/.test(filePath) ||
    /(?:^|\/)routes\/[^/]+\.(?:ts|js)$/.test(filePath) ||
    /(?:^|\/)(?:workers?|jobs?|cron|queues?)\//.test(filePath) ||
    /(?:worker|job|cron|queue|scheduler|refresh)\.(?:ts|js|mjs|cjs)$/.test(
      filePath
    )
  ) {
    return 2
  }
  return 3
}

/**
 * Reads workspace packages, Express routes, Prisma models, jobs, Next.js routes,
 * `modules.ts` files and import dependencies strictly from the default branch
 * Git tree (never from dirty working-tree files). Deterministic; no model calls.
 */
export function collectDefaultBranchSoftwareCatalog(
  repoRoot: string,
  git: GitRunner = defaultGitRunner,
  options: {
    branch?: string
    repository?: string
    repositoryId?: string | null
    applicationKey?: string
    applicationName?: string
  } = {}
): CollectedSoftwareCatalog {
  const { ref, branchName } = resolveDefaultBranchRef(
    repoRoot,
    git,
    options.branch
  )
  const commit = git(['rev-parse', ref], repoRoot).trim()
  const repository =
    options.repository?.trim() || resolveRepositoryIdentifier(repoRoot, git)

  const treeOutput = git(['ls-tree', '-r', '--name-only', ref], repoRoot)
  const paths = treeOutput
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && isCatalogRelevantPath(line))
    .sort((a, b) => a.localeCompare(b))
    .slice(0, MAX_CATALOG_FILES)

  const prioritizedForContent = paths
    .filter(needsFileContent)
    .sort((a, b) => contentPriority(a) - contentPriority(b) || a.localeCompare(b))
    .slice(0, MAX_CONTENT_FILES)
  const readSet = new Set(prioritizedForContent)

  const fileMap = new Map<string, string>()
  for (const filePath of paths) {
    if (!readSet.has(filePath)) {
      fileMap.set(filePath, '')
      continue
    }
    try {
      const content = git(['show', `${ref}:${filePath}`], repoRoot)
      fileMap.set(
        filePath,
        Buffer.byteLength(content, 'utf8') <= MAX_FILE_BYTES ? content : ''
      )
    } catch {
      fileMap.set(filePath, '')
    }
  }

  const catalog = collectSoftwareCatalog({
    files: fileMap,
    commit,
    repositoryId: options.repositoryId ?? null,
    complete: true,
    application:
      options.applicationKey || options.applicationName
        ? {
            key: options.applicationKey,
            name: options.applicationName,
          }
        : undefined,
  })

  return {
    repository,
    defaultBranch: branchName,
    branchRef: ref,
    commit,
    catalog,
  }
}

function logSoftwareHelp(out: CliOutput): void {
  out.log(
    '       software sync [--repo <path>] [--branch <ref>] [--project <id|key>] [--repository-id <id>] [--dry-run] [--json]'
  )
}

function outHelp(out: CliOutput): void {
  out.log('Usage: eight76 software <sync>')
  logSoftwareHelp(out)
}

export async function commandSoftwareSync(
  args: string[],
  deps: SoftwareSyncDeps
): Promise<number> {
  if (args.includes('--help') || args.includes('-h')) {
    outHelp(deps.out)
    return 0
  }

  const cwd = deps.cwd ?? process.cwd()
  const git = deps.git ?? defaultGitRunner
  const dryRun = args.includes('--dry-run')
  const json = args.includes('--json')
  const branch = flagValue(args, '--branch')
  const repositoryFlag = flagValue(args, '--repository')
  const repositoryIdFlag = flagValue(args, '--repository-id')
  const projectFlag = flagValue(args, '--project')
  const appKeyFlag = flagValue(args, '--application-key')
  const appNameFlag = flagValue(args, '--application-name')

  const repoRoot = resolveRepoRoot(args, cwd, git)
  const manifest = readProjectManifest(repoRoot)
  const projectRef =
    projectFlag?.trim() ||
    (manifest.status === 'ok' ? manifest.manifest.project : undefined)

  let collected: CollectedSoftwareCatalog
  try {
    collected = collectDefaultBranchSoftwareCatalog(repoRoot, git, {
      branch,
      repository: repositoryFlag,
      repositoryId: repositoryIdFlag ?? null,
      applicationKey: appKeyFlag,
      applicationName: appNameFlag,
    })
  } catch (err) {
    deps.out.log(
      `Error: ${err instanceof Error ? err.message : String(err)}`
    )
    return 1
  }

  if (dryRun) {
    if (json) {
      deps.out.log(
        JSON.stringify(
          {
            dryRun: true,
            repository: collected.repository,
            defaultBranch: collected.defaultBranch,
            commit: collected.commit,
            project: projectRef ?? null,
            counts: collected.catalog.counts,
            payload: collected.catalog.payload,
          },
          null,
          2
        )
      )
    } else {
      const c = collected.catalog.counts
      deps.out.log(
        `Dry run: ${collected.repository}@${collected.commit.slice(0, 7)} (${collected.defaultBranch}) — ${c.workspacePackages} packages, ${c.productModules} areas, ${c.expressRoutes} Express routes, ${c.prismaModels} Prisma models, ${c.jobs} jobs, ${c.nextjsRoutes} Next.js route groups, ${c.importDependencies} import dependencies.`
      )
    }
    return 0
  }

  if (!projectRef) {
    deps.out.log(
      'Error: project is required (pass --project <id|key> or configure .876/project.json).'
    )
    return 1
  }

  const api =
    deps.api !== undefined
      ? deps.api
      : await resolveDelegationApi(deps.env.homeDir)
  if (!api) {
    deps.out.log('No credentials: run eight76 login or connect first.')
    return 1
  }

  const result = await api.projects.software.seed(
    api.organizationId,
    projectRef,
    collected.catalog.payload
  )
  if (result.error) {
    deps.out.log(`Error: ${result.error.message}`)
    return 1
  }

  if (json) {
    deps.out.log(JSON.stringify(result.data, null, 2))
  } else {
    const d = result.data
    const parts = [
      `${d.created.length} created`,
      `${d.existing.length} existing`,
      `${d.missing.length} missing`,
      `${d.bindingsEnsured} bindings`,
      `${d.relationsEnsured} relations`,
    ]
    if (d.systemMap) {
      parts.push(
        `system map: ${d.systemMap.applications.length} applications, ${d.systemMap.relations.length} relations`
      )
    }
    deps.out.log(
      `Synced software catalog ${collected.repository}@${collected.commit.slice(0, 7)} (${collected.defaultBranch}): ${parts.join(', ')}.`
    )
  }

  return 0
}

export async function commandSoftware(
  env: HostEnvironment,
  out: CliOutput,
  args: string[],
  git: GitRunner = defaultGitRunner
): Promise<number> {
  const [subcommand, ...rest] = args
  if (!subcommand || subcommand === '--help' || subcommand === '-h') {
    outHelp(out)
    return subcommand ? 0 : 2
  }
  if (subcommand === 'sync') {
    return commandSoftwareSync(rest, { env, out, git })
  }
  out.log(`Unknown software command: ${subcommand}`)
  outHelp(out)
  return 2
}
