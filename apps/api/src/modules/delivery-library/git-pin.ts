import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { realpathSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { posix, relative, resolve, sep } from 'node:path'

import {
  DELIVERY_LIBRARY_REPOSITORY_ID,
  PinnedLibraryResource,
  PinnedResourceKind,
  gitCommitShaPinSchema,
} from './types.js'

const MAX_GIT_BUFFER_BYTES = 16 * 1024 * 1024

export type GitShaResolver = {
  getHeadSha?(libraryRoot: string): Promise<string | null>
  getFileCommitSha?(libraryRoot: string, relativePath: string): Promise<string | null>
  readFileAtRevision?(
    libraryRoot: string,
    relativePath: string,
    commitSha: string,
  ): Promise<Buffer | null>
  listFilesAtRevision?(libraryRoot: string, commitSha: string): Promise<string[] | null>
}

export type GitPinResolverOptions = {
  libraryRoot: string
  repositoryId?: string
  commitShaPin?: string
  gitShaResolver?: GitShaResolver
}

export type GitCompanionFile = {
  path: string
  bytes: Buffer
}

export type GitPinContext = {
  libraryRoot: string
  repoRoot: string | null
  repositoryId: string
  headCommitSha: string
  pinnedCommitSha: string | null
  listRelativeFiles(): Promise<string[]>
  readFileBytes(relativePath: string): Promise<Buffer>
  pinFile(
    kind: PinnedResourceKind,
    key: string,
    relativePath: string,
    bytes: Buffer,
    upstream?: {
      upstreamSourceUrl?: string
      upstreamLicense?: string
      upstreamCommitSha?: string
    },
    companionFiles?: GitCompanionFile[],
  ): Promise<PinnedLibraryResource>
  resolveHeadFallback(pins: Record<string, PinnedLibraryResource>): string
}

export function computeSha256Checksum(bytes: Buffer | string): string {
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`
}

export function normalizeLibraryRelativePath(relativePath: string): string {
  const forward = relativePath.replaceAll('\\', '/')
  if (
    !forward ||
    forward.startsWith('/') ||
    forward.includes('\0') ||
    forward.split('/').some((segment) => segment === '..' || segment === '.')
  ) {
    throw new Error(`Invalid delivery-library relative path: "${relativePath}"`)
  }
  return posix.normalize(forward)
}

function runGitBuffer(
  cwd: string,
  args: string[],
): Promise<{ code: number; stdout: Buffer; stderr: string }> {
  return new Promise((resolvePromise) => {
    execFile(
      'git',
      ['-C', cwd, '-c', 'core.quotepath=false', ...args],
      { encoding: 'buffer', maxBuffer: MAX_GIT_BUFFER_BYTES },
      (error, stdout, stderr) => {
        if (!error) {
          resolvePromise({
            code: 0,
            stdout: Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout ?? ''),
            stderr: Buffer.isBuffer(stderr) ? stderr.toString('utf8') : String(stderr ?? ''),
          })
          return
        }
        const exitCode = typeof (error as { code?: unknown }).code === 'number'
          ? ((error as { code: number }).code ?? 1)
          : 1
        resolvePromise({
          code: exitCode,
          stdout: Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout ?? ''),
          stderr: Buffer.isBuffer(stderr) ? stderr.toString('utf8') : String(stderr ?? error.message),
        })
      },
    )
  })
}

async function runGitText(cwd: string, args: string[]): Promise<string | null> {
  const result = await runGitBuffer(cwd, args)
  if (result.code !== 0) {
    return null
  }
  const text = result.stdout.toString('utf8').trim()
  return text.length > 0 ? text : null
}

function toPosixPath(value: string): string {
  return value.split(sep).join('/')
}

function safeRealpath(targetPath: string): string {
  try {
    return realpathSync(targetPath)
  } catch {
    return resolve(targetPath)
  }
}

async function walkDirectoryFiles(rootDir: string, currentDir = rootDir): Promise<string[]> {
  const entries = await readdir(currentDir, { withFileTypes: true })
  const collected: string[] = []

  for (const entry of entries) {
    if (entry.name === '.git' || entry.name === 'node_modules') {
      continue
    }
    const fullPath = resolve(currentDir, entry.name)
    if (entry.isDirectory()) {
      collected.push(...(await walkDirectoryFiles(rootDir, fullPath)))
    } else if (entry.isFile()) {
      const rel = toPosixPath(relative(rootDir, fullPath))
      collected.push(rel)
    }
  }

  return collected.sort()
}

function buildUncommittedPin(relativePath: string, checksum: string, headSha: string | null): string {
  const digest = createHash('sha256')
    .update(relativePath)
    .update('\0')
    .update(checksum)
    .update('\0')
    .update(headSha ?? '')
    .digest('hex')
  return `uncommitted-${digest.slice(0, 16)}`
}

export async function createGitPinContext(
  options: GitPinResolverOptions,
): Promise<GitPinContext> {
  const libraryRoot = resolve(options.libraryRoot)
  const canonicalLibraryRoot = safeRealpath(libraryRoot)
  const repositoryId = options.repositoryId?.trim() || DELIVERY_LIBRARY_REPOSITORY_ID
  const customResolver = options.gitShaResolver

  const topLevelRaw = await runGitText(libraryRoot, ['rev-parse', '--show-toplevel'])
  const repoRoot = topLevelRaw ? safeRealpath(topLevelRaw) : null

  const libSubdirRaw = repoRoot ? toPosixPath(relative(repoRoot, canonicalLibraryRoot)) : ''
  const libSubdir = libSubdirRaw && libSubdirRaw !== '.' ? libSubdirRaw : ''
  if (libSubdir.startsWith('..')) {
    throw new Error(`libraryRoot "${libraryRoot}" escapes git repository root "${repoRoot}"`)
  }

  const toRepoRelative = (relativePath: string): string => {
    const clean = normalizeLibraryRelativePath(relativePath)
    return libSubdir ? `${libSubdir}/${clean}` : clean
  }

  const fromRepoRelative = (repoRelativePath: string): string | null => {
    const normalized = repoRelativePath.replaceAll('\\', '/')
    if (!libSubdir) {
      return normalized
    }
    const prefix = `${libSubdir}/`
    return normalized.startsWith(prefix) ? normalized.slice(prefix.length) : null
  }

  let pinnedCommitSha: string | null = null
  if (options.commitShaPin !== undefined) {
    const parsedPin = gitCommitShaPinSchema.parse(options.commitShaPin)
    if (customResolver?.readFileAtRevision) {
      pinnedCommitSha = parsedPin
    } else {
      if (!repoRoot) {
        throw new Error(
          `Cannot checkout delivery-library at commitShaPin "${parsedPin}" without a git repository`,
        )
      }
      const verified = await runGitText(repoRoot, [
        'rev-parse',
        '--verify',
        `${parsedPin}^{commit}`,
      ])
      if (!verified) {
        throw new Error(`Commit SHA "${parsedPin}" not found in repository "${repoRoot}"`)
      }
      pinnedCommitSha = verified
    }
  }

  const hasCustomHeadSha = Boolean(customResolver?.getHeadSha)
  const detectedHeadSha =
    pinnedCommitSha ??
    (customResolver?.getHeadSha
      ? await customResolver.getHeadSha(libraryRoot)
      : repoRoot
        ? await runGitText(repoRoot, ['rev-parse', 'HEAD'])
        : null)

  const dirtyLibraryTree =
    !pinnedCommitSha && !hasCustomHeadSha && repoRoot
      ? Boolean(await runGitText(repoRoot, ['status', '--porcelain', '--', libSubdir || '.']))
      : false

  let headCommitSha = dirtyLibraryTree ? '' : (detectedHeadSha ?? '')

  async function listRelativeFiles(): Promise<string[]> {
    if (pinnedCommitSha && customResolver?.listFilesAtRevision) {
      const files = await customResolver.listFilesAtRevision(libraryRoot, pinnedCommitSha)
      if (files) {
        return [...files].map(normalizeLibraryRelativePath).sort()
      }
    }

    if (pinnedCommitSha && repoRoot) {
      const treeTarget = libSubdir || '.'
      const listed = await runGitText(repoRoot, [
        'ls-tree',
        '-r',
        '--name-only',
        pinnedCommitSha,
        '--',
        treeTarget,
      ])
      if (!listed) {
        return []
      }
      return listed
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map(fromRepoRelative)
        .filter((item): item is string => item !== null)
        .sort()
    }

    return walkDirectoryFiles(libraryRoot)
  }

  async function readFileBytes(relativePath: string): Promise<Buffer> {
    const clean = normalizeLibraryRelativePath(relativePath)

    if (pinnedCommitSha && customResolver?.readFileAtRevision) {
      const bytes = await customResolver.readFileAtRevision(libraryRoot, clean, pinnedCommitSha)
      if (bytes !== null) {
        return bytes
      }
    }

    if (pinnedCommitSha && repoRoot) {
      const repoRel = toRepoRelative(clean)
      const result = await runGitBuffer(repoRoot, ['show', `${pinnedCommitSha}:${repoRel}`])
      if (result.code !== 0) {
        throw new Error(
          `Failed to read "${repoRel}" at commit "${pinnedCommitSha}": ${result.stderr.trim()}`,
        )
      }
      return result.stdout
    }

    const absPath = resolve(libraryRoot, clean)
    const relCheck = toPosixPath(relative(libraryRoot, absPath))
    if (relCheck.startsWith('..')) {
      throw new Error(`Path "${relativePath}" escapes libraryRoot`)
    }
    return readFile(absPath)
  }

  function computeCombinedChecksum(
    cleanPath: string,
    bytes: Buffer,
    companionFiles?: GitCompanionFile[],
  ): string {
    if (!companionFiles || companionFiles.length === 0) {
      return computeSha256Checksum(bytes)
    }

    const digest = createHash('sha256')
    digest.update(`${cleanPath}\0${computeSha256Checksum(bytes)}\n`)
    const sortedCompanions = [...companionFiles]
      .map((item) => ({
        path: normalizeLibraryRelativePath(item.path),
        checksum: computeSha256Checksum(item.bytes),
      }))
      .sort((a, b) => a.path.localeCompare(b.path))
    for (const companion of sortedCompanions) {
      digest.update(`${companion.path}\0${companion.checksum}\n`)
    }
    return `sha256:${digest.digest('hex')}`
  }

  async function resolveFilesCommitSha(
    relativePaths: string[],
    primaryPath: string,
    checksum: string,
  ): Promise<string> {
    const cleanPaths = relativePaths.map(normalizeLibraryRelativePath)

    if (customResolver?.getFileCommitSha) {
      const resolved = await Promise.all(
        cleanPaths.map((item) => customResolver.getFileCommitSha!(libraryRoot, item)),
      )
      const present = resolved.filter((sha): sha is string => Boolean(sha))
      if (present.length === cleanPaths.length && present.length > 0) {
        return present[0]
      }
    }

    if (repoRoot) {
      const repoRels = cleanPaths.map(toRepoRelative)

      if (pinnedCommitSha) {
        const atRevisionSha = await runGitText(repoRoot, [
          'log',
          '-1',
          '--format=%H',
          pinnedCommitSha,
          '--',
          ...repoRels,
        ])
        if (atRevisionSha) {
          return atRevisionSha
        }
        return pinnedCommitSha
      }

      const [logSha, dirtyStatus] = await Promise.all([
        runGitText(repoRoot, ['log', '-1', '--format=%H', '--', ...repoRels]),
        runGitText(repoRoot, ['status', '--porcelain', '--', ...repoRels]),
      ])

      if (logSha && !dirtyStatus) {
        return logSha
      }
    }

    return buildUncommittedPin(primaryPath, checksum, detectedHeadSha)
  }

  const context: GitPinContext = {
    libraryRoot,
    repoRoot,
    repositoryId,
    headCommitSha,
    pinnedCommitSha,
    listRelativeFiles,
    readFileBytes,
    async pinFile(kind, key, relativePath, bytes, upstream, companionFiles) {
      const clean = normalizeLibraryRelativePath(relativePath)
      const checksum = computeCombinedChecksum(clean, bytes, companionFiles)
      const allPaths = [clean, ...(companionFiles?.map((item) => item.path) ?? [])]
      const commitSha = await resolveFilesCommitSha(allPaths, clean, checksum)
      return {
        kind,
        key,
        path: clean,
        commitSha,
        checksum,
        sourceRepositoryId: repositoryId,
        ...(upstream?.upstreamSourceUrl ? { upstreamSourceUrl: upstream.upstreamSourceUrl } : {}),
        ...(upstream?.upstreamLicense ? { upstreamLicense: upstream.upstreamLicense } : {}),
        ...(upstream?.upstreamCommitSha ? { upstreamCommitSha: upstream.upstreamCommitSha } : {}),
      }
    },
    resolveHeadFallback(pins) {
      if (pinnedCommitSha) {
        context.headCommitSha = pinnedCommitSha
        return pinnedCommitSha
      }

      const hasUncommittedPin = Object.values(pins).some((pin) =>
        pin.commitSha.startsWith('uncommitted-'),
      )

      if (headCommitSha && (hasCustomHeadSha || (!dirtyLibraryTree && !hasUncommittedPin))) {
        context.headCommitSha = headCommitSha
        return headCommitSha
      }

      const digest = createHash('sha256')
      for (const path of Object.keys(pins).sort()) {
        const pin = pins[path]
        digest.update(`${path}:${pin.commitSha}:${pin.checksum}\n`)
      }
      headCommitSha = `uncommitted-${digest.digest('hex').slice(0, 16)}`
      context.headCommitSha = headCommitSha
      return headCommitSha
    },
  }

  return context
}
