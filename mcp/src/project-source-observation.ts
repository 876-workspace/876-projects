import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { realpath, opendir } from 'node:fs/promises'
import { relative } from 'node:path'
import { promisify } from 'node:util'
import {
  projectSourceObservationSchema,
  type ProjectSourceObservation,
} from '@876/projects/contracts'
import { discoverProjectIdentity } from './project-identity-discovery.js'

const execute = promisify(execFile)

async function git(directory: string, args: string[]): Promise<string | null> {
  try {
    const result = await execute('git', ['-C', directory, ...args], {
      timeout: 3000,
      maxBuffer: 65536,
      encoding: 'utf8',
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    })
    return result.stdout.trim()
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      (error.code === 1 || error.code === 128 || error.code === 'ENOENT')
    )
      return null
    throw new Error('Local Git observation failed or exceeded its bounds.')
  }
}

function remoteIdentity(raw: string | null): string | null {
  if (!raw) return null
  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw)
  const scp = hasScheme
    ? null
    : raw.match(/^(?:git@)?([a-zA-Z0-9.-]+):([^/][a-zA-Z0-9._/-]*)$/)
  const candidate = scp ? `https://${scp[1]}/${scp[2]}` : raw
  try {
    const url = new URL(candidate)
    if (!['https:', 'http:', 'ssh:'].includes(url.protocol)) return null
    // Only host/path identity leaves the client, never userinfo, query or hash.
    return `https://${url.host}${url.pathname.replace(/\.git$/, '')}`
  } catch {
    return null
  }
}

/** Read the origin remote URL of the current working directory within a 1-second timeout; returns undefined on error. */
export async function readOriginRemoteUrl(
  directory: string = process.cwd()
): Promise<string | undefined> {
  try {
    const result = await execute(
      'git',
      ['-C', directory, 'remote', 'get-url', 'origin'],
      {
        timeout: 1000,
        maxBuffer: 8192,
        encoding: 'utf8',
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      }
    )
    const raw = result.stdout.trim()
    if (!raw) return undefined
    return remoteIdentity(raw) ?? undefined
  } catch {
    return undefined
  }
}

export async function observeLocalProjectSource(directory: string): Promise<{
  observation: ProjectSourceObservation
  committed: boolean
}> {
  const workingDirectory = await realpath(directory)
  const repository = await git(workingDirectory, [
    'rev-parse',
    '--show-toplevel',
  ])
  const root = repository ? await realpath(repository) : workingDirectory
  const rootPath = relative(root, workingDirectory).split('\\').join('/')
  const [revision, branch, rawRemote, status] = repository
    ? await Promise.all([
        git(root, ['rev-parse', 'HEAD']),
        git(root, ['branch', '--show-current']),
        git(root, ['config', '--get', 'remote.origin.url']),
        git(root, [
          'status',
          '--porcelain',
          '--untracked-files=normal',
          '--',
          rootPath || '.',
        ]),
      ])
    : [null, null, null, null]
  const identity = await discoverProjectIdentity(root, rootPath, revision)
  const remoteUrl = remoteIdentity(rawRemote)
  const provider = remoteUrl ? new URL(remoteUrl).hostname : null
  const acceptedRevision =
    repository && revision && status === ''
      ? await git(root, ['rev-parse', 'HEAD'])
      : null
  const workspaceEntries: string[] = []
  let inspected = 0
  const entries = await opendir(workingDirectory)
  for await (const entry of entries) {
    if (inspected++ === 80) break
    if (
      entry.name === 'node_modules' ||
      /^(?:credentials?(?:\.|$)|secret(?:[-_.]|$))|\.(?:pem|key|p12|pfx)$/i.test(
        entry.name
      ) ||
      (entry.name.startsWith('.') && entry.name !== '.github')
    )
      continue
    if (!entry.isFile() && !entry.isDirectory()) continue
    workspaceEntries.push(entry.name)
    if (workspaceEntries.length === 40) break
  }
  return {
    observation: projectSourceObservationSchema.parse({
      key: createHash('sha256')
        .update(`${remoteUrl ?? root}\0${rootPath}`)
        .digest('hex'),
      kind: repository ? 'git' : 'workspace',
      rootPath,
      worktree: {
        clean: Boolean(
          revision && acceptedRevision === revision && status === ''
        ),
        scope: rootPath || null,
      },
      vcs: repository
        ? {
            provider:
              provider === 'github.com'
                ? 'github'
                : provider === 'gitlab.com'
                  ? 'gitlab'
                  : provider === 'bitbucket.org'
                    ? 'bitbucket'
                    : remoteUrl
                      ? 'other'
                      : null,
            remoteUrl,
            branch,
            revision,
          }
        : null,
      packageIdentity: identity.packageIdentity ?? null,
      manifests: identity.manifests,
      workspaceEntries: workspaceEntries.sort(),
      trust: 'client-observed',
      observedAt: Math.floor(Date.now() / 1000),
    }),
    committed: Boolean(
      revision && acceptedRevision === revision && status === ''
    ),
  }
}
