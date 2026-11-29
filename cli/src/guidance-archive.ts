import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { redactSecrets } from './daemon/redact.js'
import type { HostEnvironment } from './env.js'
import { resolveDelegationApi } from './daemon/delegations.js'
import {
  commandGuidanceCheck,
  commandGuidanceDiff,
  commandGuidanceSync,
} from './guidance-sync.js'

export interface CliOutput {
  log(message: string): void
}

export type GitRunner = (args: string[], cwd: string) => string

export const defaultGitRunner: GitRunner = (args, cwd) => {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

function flagValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag)
  return index >= 0 ? args[index + 1] : undefined
}

export function isArchiveTarget(filePath: string): boolean {
  const norm = filePath.replace(/\\/g, '/')
  const base = norm.split('/').pop()
  if (base === 'CLAUDE.md' || base === 'AGENTS.md' || base === 'GEMINI.md') {
    return true
  }
  if (
    norm.endsWith('.md') &&
    (norm.startsWith('.agents/rules/') ||
      norm.startsWith('.agents/skills/') ||
      norm.includes('/.agents/rules/') ||
      norm.includes('/.agents/skills/'))
  ) {
    return true
  }
  return false
}

export type CollectedInstructions = {
  files: Array<{ path: string; content: string }>
  skipped: Array<{ path: string; reason: string }>
  revision: string
  remoteUrl?: string
  repository: string
}

export function collectInstructions(
  repoPath: string,
  git: GitRunner = defaultGitRunner
): CollectedInstructions {
  const revision = git(['rev-parse', 'HEAD'], repoPath).trim()
  let remoteUrl: string | undefined
  try {
    const raw = git(['remote', 'get-url', 'origin'], repoPath).trim()
    if (raw) remoteUrl = raw
  } catch {
    // remote origin might not exist
  }
  const repository = remoteUrl || path.basename(repoPath)

  const lsOutput = git(['ls-files'], repoPath)
  const candidatePaths = lsOutput
    .split('\n')
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && isArchiveTarget(p))

  const files: Array<{ path: string; content: string }> = []
  const skipped: Array<{ path: string; reason: string }> = []

  for (const filePath of candidatePaths) {
    const content = git(['show', `HEAD:${filePath}`], repoPath)
    if (Buffer.byteLength(content, 'utf8') > 131072) {
      skipped.push({ path: filePath, reason: 'too large' })
      continue
    }
    if (redactSecrets(content) !== content) {
      skipped.push({ path: filePath, reason: 'possible secret' })
      continue
    }
    files.push({ path: filePath, content })
  }

  return {
    files,
    skipped,
    revision,
    remoteUrl,
    repository,
  }
}

export function formatImportRepoSummary(params: {
  count: number
  repository: string
  shortSha: string
  skipped: Array<{ path: string; reason: string }>
}): string {
  const reasons =
    params.skipped.length === 0
      ? 'none'
      : params.skipped.map((s) => `${s.path} (${s.reason})`).join(', ')
  return `Archived ${params.count} instruction files from ${params.repository}@${params.shortSha} (${params.skipped.length} skipped: ${reasons}). They are stored, not delivered to agents.`
}

function logGuidanceHelp(out: CliOutput): void {
  out.log(
    '       guidance sync [--channel canary] [--repo <path>]            Write the shared rules and skills that apply to this repository'
  )
  out.log(
    "       guidance check [--strict] [--repo <path>]                  Compare this repository's copies with 876 Projects"
  )
  out.log(
    '       guidance diff <slug> [--repo <path>]                       Show how a copy differs from the published revision'
  )
  out.log(
    '       guidance diff --all [--json] [--repo <path>]               Show every shared file that differs'
  )
  out.log(
    "       guidance diff <slug> --propose-upstream [--repo <path>]    Send this repository's edit to 876 as a draft revision"
  )
  out.log(
    "       guidance import-repo --project <id|key> [--repo <path>]   Archive this repository's agent instructions in 876"
  )
}

export async function commandGuidance(
  env: HostEnvironment,
  out: CliOutput,
  args: string[],
  git: GitRunner = defaultGitRunner
): Promise<number> {
  const [subcommand, ...rest] = args
  if (!subcommand || subcommand === '--help' || subcommand === '-h') {
    out.log('Usage: eight76 guidance <sync|check|diff|import-repo>')
    logGuidanceHelp(out)
    return subcommand ? 0 : 2
  }
  if (subcommand === 'sync') {
    return commandGuidanceSync(rest, { env, out, git })
  }
  if (subcommand === 'check') {
    return commandGuidanceCheck(rest, { env, out, git })
  }
  if (subcommand === 'diff') {
    return commandGuidanceDiff(rest, { env, out, git })
  }
  if (subcommand !== 'import-repo') {
    out.log(`Unknown guidance command: ${subcommand}`)
    out.log('Usage: eight76 guidance <sync|check|diff|import-repo>')
    logGuidanceHelp(out)
    return 2
  }

  const project = flagValue(rest, '--project')
  if (!project) {
    out.log('Error: --project <id|key> is required.')
    out.log(
      'Usage: eight76 guidance import-repo --project <id|key> [--repo <path>]'
    )
    return 1
  }

  let repoPath = flagValue(rest, '--repo')
  if (!repoPath) {
    try {
      repoPath = git(['rev-parse', '--show-toplevel'], process.cwd()).trim()
    } catch {
      repoPath = process.cwd()
    }
  }

  const api = await resolveDelegationApi(env.homeDir)
  if (!api) {
    out.log('No credentials: run eight76 login or connect first.')
    return 1
  }

  let collected: CollectedInstructions
  try {
    collected = collectInstructions(repoPath, git)
  } catch (err) {
    out.log(
      `Failed to collect repository instructions: ${err instanceof Error ? err.message : String(err)}`
    )
    return 1
  }

  const result = await api.projects.guidance.archiveInstructions(
    api.organizationId,
    project,
    {
      revision: collected.revision,
      remoteUrl: collected.remoteUrl,
      files: collected.files,
    }
  )

  if (result.error) {
    out.log(`Error: ${result.error.message}`)
    return 1
  }

  const allSkipped = [...collected.skipped, ...result.data.skipped]
  const count = result.data.archived + result.data.updated
  const shortSha = collected.revision.slice(0, 7)
  const summary = formatImportRepoSummary({
    count,
    repository: collected.repository,
    shortSha,
    skipped: allSkipped,
  })

  out.log(summary)
  return 0
}
