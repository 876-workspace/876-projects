import {
  DOCS_REFERENCE_KINDS,
  findReferencePublication,
  formatContractCoverage,
  formatEntityReference,
  formatErrorEntry,
  formatErrorIndex,
  formatPublicationIndex,
  formatReferenceIndex,
  formatSearchResults,
  referenceIndexEntries,
  type DocsCheckUnitsResult,
  type DocsReferenceKind,
} from '@876/projects/contracts'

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

/**
 * `eight76 docs`: read any Project's references you may read, without its
 * repository (Phase 13), and check this repository's changes against Docs.
 * Lists print titles and keys; a single read prints one contract.
 */
export type DocsCommandDeps = {
  env: HostEnvironment
  out: CliOutput
  api?: DelegationApi | null
  git?: GitRunner
  cwd?: string
}

const USAGE = [
  'Usage: eight76 docs <command> [--project <id|key>] [--json]',
  '       docs list [--project <key>]',
  '       docs search <query> [--project <key>]',
  '       docs reference --kind api|sdk [--entity <key>] [--project <key>]',
  '       docs errors [--code <code>] [--project <key>]',
  '       docs coverage [--project <key>]',
  '       docs check --changed [--base <ref>] [--project <key>]',
  '--project defaults to the Project in .876/project.json.',
]

/** The most changed paths one check sends, the limit the API accepts. */
export const DOCS_CHECK_PATH_LIMIT = 200

function flagValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag)
  const value = index >= 0 ? args[index + 1] : undefined
  return value && !value.startsWith('--') ? value : undefined
}

function positional(args: string[]): string[] {
  const valued = new Set([
    '--project',
    '--kind',
    '--entity',
    '--code',
    '--base',
  ])
  const values: string[] = []
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!
    if (valued.has(arg)) index += 1
    else if (!arg.startsWith('--')) values.push(arg)
  }
  return values
}

function lines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

/**
 * Paths changed on this branch: committed since it left the default branch,
 * plus uncommitted and untracked files. Deleted files are marked.
 */
export function changedPaths(
  repoRoot: string,
  git: GitRunner = defaultGitRunner,
  baseOverride?: string
): { path: string; status?: 'deleted' }[] {
  const { ref } = resolveDefaultBranchRef(repoRoot, git, baseOverride)
  let base = ref
  try {
    base = git(['merge-base', ref, 'HEAD'], repoRoot).trim() || ref
  } catch {
    // No common history (shallow clone): compare with the ref itself.
  }
  const byPath = new Map<string, 'deleted' | undefined>()
  for (const line of lines(
    git(['diff', '--name-status', '--no-renames', base], repoRoot)
  )) {
    const [status, ...rest] = line.split(/\s+/)
    const file = rest.join(' ')
    if (file) byPath.set(file, status === 'D' ? 'deleted' : undefined)
  }
  for (const file of lines(
    git(['ls-files', '--others', '--exclude-standard'], repoRoot)
  ))
    byPath.set(file, undefined)
  return [...byPath.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, status]) => (status ? { path, status } : { path }))
}

/** The check answer as the work it asks for. */
export function formatDocsCheck(result: DocsCheckUnitsResult): string {
  const changes = result.requiredChanges.filter((change) => !change.satisfied)
  const out = [
    changes.length === 0
      ? 'No documentation changes are required for these paths.'
      : `${changes.length} documentation changes required:`,
    ...changes.map(
      (change) =>
        `- ${change.action} ${change.unitKind} ${change.entityKey} in ${change.publication.slug}${change.publication.exists ? '' : ' (publication created on write)'}${change.pageKey ? ` (page ${change.pageKey})` : ''}`
    ),
  ]
  const done = result.requiredChanges.length - changes.length
  if (done > 0) out.push(`${done} already have a draft.`)
  if (result.unrelatedGaps.count > 0)
    out.push(
      `${result.unrelatedGaps.count} gaps outside this change do not block it.`
    )
  if (result.completionBlocked)
    out.push(
      'Issue completion waits until each required change has a draft from docs.write.'
    )
  return out.join('\n')
}

export async function commandDocs(
  args: string[],
  deps: DocsCommandDeps
): Promise<number> {
  const out = deps.out
  const [command, ...rest] = args
  if (!command || command === '--help' || command === '-h') {
    for (const line of USAGE) out.log(line)
    return command ? 0 : 2
  }
  const json = rest.includes('--json')
  const cwd = deps.cwd ?? process.cwd()
  const manifest = readProjectManifest(cwd)
  const projectRef =
    flagValue(rest, '--project')?.trim() ||
    (manifest.status === 'ok' ? manifest.manifest.project : undefined)
  if (!projectRef) {
    out.log(
      'Error: project is required (pass --project <id|key> or configure .876/project.json).'
    )
    return 1
  }
  const api =
    deps.api !== undefined
      ? deps.api
      : await resolveDelegationApi(deps.env.homeDir)
  if (!api) {
    out.log('No credentials: run eight76 login or connect first.')
    return 1
  }
  const docs = api.projects.docs
  const org = api.organizationId
  const print = <T>(
    result: { data: T | null; error: { message: string } | null },
    text: (data: T) => string,
    shape: (data: T) => unknown = (data) => data
  ) => {
    if (result.error || result.data === null) {
      out.log(`Error: ${result.error?.message ?? 'No data returned.'}`)
      return 1
    }
    const data = result.data
    out.log(json ? JSON.stringify(shape(data), null, 2) : text(data))
    return 0
  }

  switch (command) {
    case 'list':
      return print(
        await docs.publications.list(org, projectRef),
        formatPublicationIndex
      )
    case 'search': {
      const query = positional(rest).join(' ').trim()
      if (!query) {
        out.log('Usage: eight76 docs search <query> [--project <key>]')
        return 2
      }
      return print(
        await docs.search(org, projectRef, query),
        formatSearchResults,
        (data) => data.items
      )
    }
    case 'reference': {
      const kind = flagValue(rest, '--kind')
      const entity = flagValue(rest, '--entity')
      if (entity)
        return print(
          await docs.entities.retrieve(org, projectRef, entity),
          (data) => formatEntityReference(data)
        )
      if (kind !== 'api' && kind !== 'sdk') {
        out.log(
          'Usage: eight76 docs reference --kind api|sdk [--entity <key>] [--project <key>]'
        )
        return 2
      }
      const list = await docs.publications.list(org, projectRef)
      if (list.error) {
        out.log(`Error: ${list.error.message}`)
        return 1
      }
      const publication = findReferencePublication(
        list.data,
        kind as DocsReferenceKind
      )
      if (!publication) {
        out.log(
          json
            ? JSON.stringify({ publication: null, entries: [] }, null, 2)
            : `No ${DOCS_REFERENCE_KINDS[kind as DocsReferenceKind]} publication in ${projectRef} yet.`
        )
        return 0
      }
      return print(
        await docs.publications.retrieve(org, projectRef, publication.slug),
        formatReferenceIndex,
        (data) => ({
          publication: { slug: data.slug, kind: data.kind, title: data.title },
          entries: referenceIndexEntries(data),
        })
      )
    }
    case 'errors': {
      const code = flagValue(rest, '--code')
      if (code)
        return print(
          await docs.errors.retrieve(org, projectRef, code),
          formatErrorEntry
        )
      return print(
        await docs.errors.list(org, projectRef),
        (data) => formatErrorIndex(data.data),
        (data) =>
          data.data.map((entry) => ({
            code: entry.code,
            status: entry.status,
            state: entry.state,
          }))
      )
    }
    case 'coverage':
      return print(
        await docs.contractCoverage(org, projectRef),
        formatContractCoverage,
        (data) => ({ totals: data.totals, byPublication: data.byPublication })
      )
    case 'check': {
      if (!rest.includes('--changed')) {
        out.log(
          'Usage: eight76 docs check --changed [--base <ref>] [--project <key>]'
        )
        return 2
      }
      const git = deps.git ?? defaultGitRunner
      let repoRoot = cwd
      try {
        repoRoot = git(['rev-parse', '--show-toplevel'], cwd).trim() || cwd
      } catch {
        out.log('Error: docs check --changed runs inside a git repository.')
        return 1
      }
      const paths = changedPaths(repoRoot, git, flagValue(rest, '--base'))
      if (paths.length === 0) {
        out.log('No changed paths on this branch.')
        return 0
      }
      if (paths.length > DOCS_CHECK_PATH_LIMIT)
        out.log(
          `Checking the first ${DOCS_CHECK_PATH_LIMIT} of ${paths.length} changed paths.`
        )
      return print(
        await docs.checkUnits(org, projectRef, {
          paths: paths.slice(0, DOCS_CHECK_PATH_LIMIT),
        }),
        formatDocsCheck
      )
    }
    default:
      for (const line of USAGE) out.log(line)
      return 2
  }
}
