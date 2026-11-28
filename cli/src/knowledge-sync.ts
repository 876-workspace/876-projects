import { createHash } from 'node:crypto'
import path from 'node:path'

import {
  classifyKnowledgeFile,
  normalizeKnowledgePath,
  parseKnowledgeFile,
  type KnowledgeSyncFileInput,
  type KnowledgeSyncInput,
  type KnowledgeSyncParseError,
} from '@876/projects'

import { resolveDelegationApi, type DelegationApi } from './daemon/delegations.js'
import type { HostEnvironment } from './env.js'
import {
  defaultGitRunner,
  type CliOutput,
  type GitRunner,
} from './guidance-archive.js'

export type KnowledgeSyncDeps = {
  env: HostEnvironment
  out: CliOutput
  git?: GitRunner
  api?: DelegationApi | null
  cwd?: string
}

export type CollectedKnowledgeFiles = {
  repository: string
  defaultBranch: string
  branchRef: string
  commit: string
  files: KnowledgeSyncFileInput[]
  parseErrors: KnowledgeSyncParseError[]
}

function flagValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag)
  return index >= 0 ? args[index + 1] : undefined
}

function sha256Hash(text: string): string {
  return `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}`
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
    // No origin remote configured; fall back to repository directory name.
  }
  return path.basename(repoRoot)
}

function stripBranchRefPrefix(ref: string): string {
  return ref
    .replace(/^refs\/remotes\/origin\//, '')
    .replace(/^refs\/heads\//, '')
    .replace(/^origin\//, '')
}

function gitRefExists(repoRoot: string, ref: string, git: GitRunner): boolean {
  try {
    const out = git(['rev-parse', '--verify', '--quiet', ref], repoRoot).trim()
    return out.length > 0
  } catch {
    return false
  }
}

export function resolveDefaultBranchRef(
  repoRoot: string,
  git: GitRunner = defaultGitRunner,
  branchOverride?: string
): { ref: string; branchName: string } {
  if (branchOverride?.trim()) {
    const ref = branchOverride.trim()
    return { ref, branchName: stripBranchRefPrefix(ref) }
  }

  try {
    const originHead = git(
      ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'],
      repoRoot
    ).trim()
    if (originHead && gitRefExists(repoRoot, originHead, git)) {
      return { ref: originHead, branchName: stripBranchRefPrefix(originHead) }
    }
  } catch {
    // origin/HEAD not set; try conventional default branches next.
  }

  const candidates = ['origin/main', 'origin/master', 'main', 'master', 'HEAD']
  for (const candidate of candidates) {
    if (gitRefExists(repoRoot, candidate, git)) {
      return { ref: candidate, branchName: stripBranchRefPrefix(candidate) }
    }
  }

  throw new Error(
    'Could not resolve a default branch ref (tried origin/HEAD, origin/main, origin/master, main, master, HEAD).'
  )
}

/**
 * Reads `.agents/adr/NNNN-slug.md`, `GLOSSARY.md` (root or package-level), and
 * `GLOSSARY-MAP.md` strictly from the default branch Git tree (never from dirty
 * working-tree files).
 */
export function collectDefaultBranchKnowledgeFiles(
  repoRoot: string,
  git: GitRunner = defaultGitRunner,
  options: { branch?: string; repository?: string } = {}
): CollectedKnowledgeFiles {
  const { ref, branchName } = resolveDefaultBranchRef(
    repoRoot,
    git,
    options.branch
  )
  const commit = git(['rev-parse', ref], repoRoot).trim()
  const repository =
    options.repository?.trim() || resolveRepositoryIdentifier(repoRoot, git)

  const treeOutput = git(['ls-tree', '-r', '--name-only', ref], repoRoot)
  const candidatePaths = treeOutput
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && classifyKnowledgeFile(line) !== null)
    .sort((a, b) => a.localeCompare(b))

  const files: KnowledgeSyncFileInput[] = []
  const parseErrors: KnowledgeSyncParseError[] = []

  for (const rawPath of candidatePaths) {
    const normalizedPath = normalizeKnowledgePath(rawPath)
    const kind = classifyKnowledgeFile(normalizedPath)
    if (!kind) continue
    const content = git(['show', `${ref}:${rawPath}`], repoRoot)
    const contentHash = sha256Hash(content)
    const parsed = parseKnowledgeFile(normalizedPath, content)

    if (parsed.ok) {
      files.push({
        path: normalizedPath,
        kind,
        contentHash,
        content,
      })
    } else {
      const fileErrors = parsed.errors.map((err) => ({
        line: err.line,
        reason: err.reason,
      }))
      files.push({
        path: normalizedPath,
        kind,
        contentHash,
        content,
        parseErrors: fileErrors,
      })
      for (const err of fileErrors) {
        parseErrors.push({
          path: normalizedPath,
          line: err.line,
          reason: err.reason,
        })
      }
    }
  }

  return {
    repository,
    defaultBranch: branchName,
    branchRef: ref,
    commit,
    files,
    parseErrors,
  }
}

function logKnowledgeHelp(out: CliOutput): void {
  out.log(
    '       knowledge sync [--repo <path>] [--repository <id|url>] [--branch <ref>] [--project <id|key>] [--split-from <id|url> [--strip-prefix <prefix>] [--add-prefix <prefix>]] [--dry-run] [--json]'
  )
}

export async function commandKnowledgeSync(
  args: string[],
  deps: KnowledgeSyncDeps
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
  const project = flagValue(args, '--project')
  const splitFromRepository = flagValue(args, '--split-from')
  const stripPrefix = flagValue(args, '--strip-prefix')
  const addPrefix = flagValue(args, '--add-prefix')

  const repoRoot = resolveRepoRoot(args, cwd, git)

  let collected: CollectedKnowledgeFiles
  try {
    collected = collectDefaultBranchKnowledgeFiles(repoRoot, git, {
      branch,
      repository: repositoryFlag,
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
            files: collected.files.map((f) => ({
              path: f.path,
              kind: f.kind,
              contentHash: f.contentHash,
              parseErrors: f.parseErrors ?? [],
            })),
            errors: collected.parseErrors,
          },
          null,
          2
        )
      )
    } else {
      deps.out.log(
        `Dry run: ${collected.files.length} knowledge files on ${collected.defaultBranch} (${collected.commit.slice(0, 7)}) in ${collected.repository}.`
      )
      for (const err of collected.parseErrors) {
        deps.out.log(`${err.path}:${err.line}: ${err.reason}`)
      }
    }
    return collected.parseErrors.length > 0 ? 1 : 0
  }

  const api =
    deps.api !== undefined
      ? deps.api
      : await resolveDelegationApi(deps.env.homeDir)
  if (!api) {
    deps.out.log('No credentials: run eight76 login or connect first.')
    return 1
  }

  const payload: KnowledgeSyncInput = {
    repository: collected.repository,
    commit: collected.commit,
    defaultBranch: collected.defaultBranch,
    complete: true,
    ...(project ? { project } : {}),
    ...(splitFromRepository
      ? {
          splitFrom: {
            repository: splitFromRepository,
            ...(stripPrefix ? { stripPrefix } : {}),
            ...(addPrefix ? { addPrefix } : {}),
          },
        }
      : {}),
    files: collected.files,
  }

  const result = await api.projects.knowledge.knowledgeSources.sync(
    api.organizationId,
    payload
  )
  if (result.error) {
    deps.out.log(`Error: ${result.error.message}`)
    return 1
  }

  if (json) {
    deps.out.log(JSON.stringify(result.data, null, 2))
  } else {
    const s = result.data.summary
    const parts = [
      `${s.created} created`,
      `${s.updated} updated`,
      `${s.renamed} renamed`,
      ...(s.movedRepository > 0 ? [`${s.movedRepository} moved`] : []),
      `${s.markedMissing} missing`,
      `${s.unchanged} unchanged`,
      ...(s.errors > 0 ? [`${s.errors} errors`] : []),
    ]
    deps.out.log(
      `Synced ${collected.repository}@${collected.commit.slice(0, 7)} (${collected.defaultBranch}): ${parts.join(', ')}.`
    )
    for (const err of result.data.errors) {
      deps.out.log(`${err.path}:${err.line}: ${err.reason}`)
    }
  }

  return result.data.errors.length > 0 ? 1 : 0
}

function outHelp(out: CliOutput): void {
  out.log('Usage: eight76 knowledge <sync>')
  logKnowledgeHelp(out)
}

export async function commandKnowledge(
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
    return commandKnowledgeSync(rest, { env, out, git })
  }
  out.log(`Unknown knowledge command: ${subcommand}`)
  outHelp(out)
  return 2
}
