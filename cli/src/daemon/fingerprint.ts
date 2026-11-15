import { createHash, type Hash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, readFile, readlink, realpath, stat } from 'node:fs/promises'
import { execFile, spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

const EMPTY_TREE_SHA = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'
const LOCKFILE_CANDIDATES = ['pnpm-lock.yaml', 'package-lock.json', 'yarn.lock'] as const

export type VerificationToolchain = {
  node: string
  pnpm: string | null
  tsc: string | null
  vitest: string | null
  platform: string
}

export type VerificationFingerprintInput = {
  command: string[]
  cwd: string
  toolchain?: Partial<VerificationToolchain>
  resolvePnpmVersion?: () => Promise<string | null>
  resolvePackageVersion?: (
    packageName: 'typescript' | 'vitest',
    cwd: string,
    repoRoot: string
  ) => Promise<string | null>
}

export type VerificationFingerprintResult = {
  fingerprint: string
  relCwd: string
  repoRoot: string
  toolchain: VerificationToolchain
}

function feedField(hash: Hash, tag: string, value: string | Buffer): void {
  const buf = typeof value === 'string' ? Buffer.from(value, 'utf8') : value
  hash.update(tag, 'utf8')
  hash.update('\0')
  hash.update(String(buf.length), 'utf8')
  hash.update('\0')
  hash.update(buf)
  hash.update('\0')
}

async function runGitBuffer(cwd: string, args: string[]): Promise<{ code: number; stdout: Buffer; stderr: string }> {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn('git', args, {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const stdoutChunks: Buffer[] = []
    const stderrChunks: Buffer[] = []
    child.stdout.on('data', (chunk: Buffer) => stdoutChunks.push(chunk))
    child.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk))
    child.once('error', rejectPromise)
    child.once('close', (code) => {
      resolvePromise({
        code: code ?? 1,
        stdout: Buffer.concat(stdoutChunks),
        stderr: Buffer.concat(stderrChunks).toString('utf8').trim(),
      })
    })
  })
}

async function hashGitCommandStdout(repoRoot: string, args: string[]): Promise<string> {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn('git', args, {
      cwd: repoRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const hash = createHash('sha256')
    const stderrChunks: Buffer[] = []
    child.stdout.on('data', (chunk: Buffer) => hash.update(chunk))
    child.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk))
    child.once('error', rejectPromise)
    child.once('close', (code) => {
      if ((code ?? 1) !== 0) {
        const stderr = Buffer.concat(stderrChunks).toString('utf8').trim()
        rejectPromise(new Error(`git ${args.join(' ')} failed (${code}): ${stderr || 'unknown error'}`))
        return
      }
      resolvePromise(hash.digest('hex'))
    })
  })
}

async function hashFileContents(filePath: string): Promise<string> {
  return new Promise((resolvePromise, rejectPromise) => {
    const hash = createHash('sha256')
    const stream = createReadStream(filePath)
    stream.on('data', (chunk: string | Buffer) => hash.update(chunk))
    stream.once('error', rejectPromise)
    stream.once('end', () => resolvePromise(hash.digest('hex')))
  })
}

async function readPackageVersionFromFile(packageJsonPath: string): Promise<string | null> {
  try {
    const raw = await readFile(packageJsonPath, 'utf8')
    const parsed = JSON.parse(raw) as { version?: unknown }
    return typeof parsed.version === 'string' && parsed.version.trim() ? parsed.version.trim() : null
  } catch {
    return null
  }
}

async function defaultResolvePackageVersion(
  packageName: 'typescript' | 'vitest',
  cwd: string,
  repoRoot: string
): Promise<string | null> {
  const searchAnchors = [cwd, repoRoot]
  for (const anchor of searchAnchors) {
    try {
      const req = createRequire(join(anchor, 'package.json'))
      const pkgJsonPath = req.resolve(`${packageName}/package.json`, { paths: [cwd, repoRoot] })
      const version = await readPackageVersionFromFile(pkgJsonPath)
      if (version) return version
    } catch {
      // Fallback below handles packages whose exports omit ./package.json or temp test layouts.
    }
  }

  let current = cwd
  const rootBoundary = resolve(repoRoot)
  while (true) {
    const candidate = join(current, 'node_modules', packageName, 'package.json')
    const version = await readPackageVersionFromFile(candidate)
    if (version) return version
    if (current === rootBoundary) break
    const parent = dirname(current)
    if (parent === current) break
    current = parent
  }

  return null
}

async function defaultResolvePnpmVersion(): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync('pnpm', ['--version'], {
      timeout: 5000,
      encoding: 'utf8',
    })
    const version = stdout.trim()
    return version || null
  } catch {
    return null
  }
}

/** Resolve deterministic toolchain metadata without spawning tsc or vitest. */
export async function resolveVerificationToolchain(input: {
  cwd: string
  repoRoot: string
  overrides?: Partial<VerificationToolchain>
  resolvePnpmVersion?: () => Promise<string | null>
  resolvePackageVersion?: (
    packageName: 'typescript' | 'vitest',
    cwd: string,
    repoRoot: string
  ) => Promise<string | null>
}): Promise<VerificationToolchain> {
  const overrides = input.overrides ?? {}
  const resolvePkg = input.resolvePackageVersion ?? defaultResolvePackageVersion
  const resolvePnpm = input.resolvePnpmVersion ?? defaultResolvePnpmVersion

  const [pnpm, tsc, vitest] = await Promise.all([
    overrides.pnpm !== undefined ? Promise.resolve(overrides.pnpm) : resolvePnpm(),
    overrides.tsc !== undefined ? Promise.resolve(overrides.tsc) : resolvePkg('typescript', input.cwd, input.repoRoot),
    overrides.vitest !== undefined ? Promise.resolve(overrides.vitest) : resolvePkg('vitest', input.cwd, input.repoRoot),
  ])

  return {
    node: overrides.node ?? process.version,
    pnpm,
    tsc,
    vitest,
    platform: overrides.platform ?? process.platform,
  }
}

async function resolveCanonicalRepo(cwdInput: string): Promise<{ canonicalCwd: string; canonicalRepoRoot: string; relCwd: string }> {
  const canonicalCwd = await realpath(cwdInput)
  const rootResult = await runGitBuffer(canonicalCwd, ['rev-parse', '--show-toplevel'])
  if (rootResult.code !== 0) {
    throw new Error(`Cannot compute verification fingerprint outside a git repository (${canonicalCwd}): ${rootResult.stderr || 'not a git repository'}`)
  }
  const rawRoot = rootResult.stdout.toString('utf8').trim()
  if (!rawRoot) {
    throw new Error(`git rev-parse --show-toplevel returned an empty path for ${canonicalCwd}`)
  }
  const canonicalRepoRoot = await realpath(rawRoot)
  const rawRel = relative(canonicalRepoRoot, canonicalCwd)
  const relCwd = rawRel ? rawRel.split(sep).join('/') : '.'
  return { canonicalCwd, canonicalRepoRoot, relCwd }
}

async function resolveLockfileDigest(repoRoot: string): Promise<{ name: string; digest: string } | null> {
  for (const name of LOCKFILE_CANDIDATES) {
    const path = join(repoRoot, name)
    try {
      const info = await stat(path)
      if (!info.isFile()) continue
      const digest = await hashFileContents(path)
      return { name, digest }
    } catch {
      continue
    }
  }
  return null
}

/**
 * Compute a deterministic sha256 fingerprint for a verification check covering
 * git HEAD tree, tracked binary diff, sorted untracked non-ignored files,
 * lockfile digest, command argv + relative cwd, and toolchain metadata.
 */
export async function computeVerificationFingerprint(
  input: VerificationFingerprintInput
): Promise<VerificationFingerprintResult> {
  if (!Array.isArray(input.command) || input.command.length === 0) {
    throw new Error('Verification fingerprint requires a non-empty command array.')
  }

  const { canonicalCwd, canonicalRepoRoot, relCwd } = await resolveCanonicalRepo(input.cwd)
  const hash = createHash('sha256')

  const headTreePromise = runGitBuffer(canonicalRepoRoot, ['rev-parse', '--verify', '--quiet', 'HEAD^{tree}'])
  const untrackedPromise = runGitBuffer(canonicalRepoRoot, [
    '-c',
    'core.quotePath=false',
    'ls-files',
    '--others',
    '--exclude-standard',
    '-z',
  ])
  const lockfilePromise = resolveLockfileDigest(canonicalRepoRoot)
  const toolchainPromise = resolveVerificationToolchain({
    cwd: canonicalCwd,
    repoRoot: canonicalRepoRoot,
    overrides: input.toolchain,
    resolvePnpmVersion: input.resolvePnpmVersion,
    resolvePackageVersion: input.resolvePackageVersion,
  })

  // 1. HEAD tree SHA (handle unborn HEAD cleanly using git's empty tree hash).
  const headTreeResult = await headTreePromise
  const hasHead = headTreeResult.code === 0 && headTreeResult.stdout.toString('utf8').trim().length > 0
  const treeSha = hasHead ? headTreeResult.stdout.toString('utf8').trim() : EMPTY_TREE_SHA
  feedField(hash, 'head-tree', treeSha)

  // 2. Binary diff of tracked changes (or staged diff when HEAD is unborn).
  const diffArgs = hasHead
    ? ['diff', '--no-ext-diff', 'HEAD', '--binary']
    : ['diff', '--no-ext-diff', '--cached', '--binary']
  const [diffDigest, untrackedResult, lockfile, toolchain] = await Promise.all([
    hashGitCommandStdout(canonicalRepoRoot, diffArgs),
    untrackedPromise,
    lockfilePromise,
    toolchainPromise,
  ])
  feedField(hash, 'tracked-diff-sha256', diffDigest)

  // 3. Sorted list and content hashes of untracked non-ignored files.
  if (untrackedResult.code !== 0) {
    throw new Error(`git ls-files failed (${untrackedResult.code}): ${untrackedResult.stderr || 'unknown error'}`)
  }

  const rawPaths = untrackedResult.stdout
    .toString('utf8')
    .split('\0')
    .filter((entry) => entry.length > 0)
  rawPaths.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))

  feedField(hash, 'untracked-count', String(rawPaths.length))
  for (const relPath of rawPaths) {
    const absPath = resolve(canonicalRepoRoot, ...relPath.split('/'))
    let entryKind = 'missing'
    let entryPayload = ''
    try {
      const info = await lstat(absPath)
      if (info.isSymbolicLink()) {
        entryKind = 'symlink'
        entryPayload = await readlink(absPath)
      } else if (info.isFile()) {
        entryKind = 'file'
        entryPayload = await hashFileContents(absPath)
      } else if (info.isDirectory()) {
        entryKind = 'dir'
      } else {
        entryKind = 'other'
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error
      }
    }
    feedField(hash, 'untracked-path', relPath)
    feedField(hash, 'untracked-kind', entryKind)
    feedField(hash, 'untracked-digest', entryPayload)
  }

  // 4. Lockfile hash at repository root.
  feedField(hash, 'lockfile-name', lockfile?.name ?? 'none')
  feedField(hash, 'lockfile-digest', lockfile?.digest ?? '')

  // 5. Command argv and repository-relative working directory.
  feedField(hash, 'rel-cwd', relCwd)
  feedField(hash, 'command-argc', String(input.command.length))
  for (const arg of input.command) {
    feedField(hash, 'command-arg', arg)
  }

  // 6. Deterministic toolchain JSON.
  const canonicalToolchain: VerificationToolchain = {
    node: toolchain.node,
    pnpm: toolchain.pnpm,
    tsc: toolchain.tsc,
    vitest: toolchain.vitest,
    platform: toolchain.platform,
  }
  feedField(hash, 'toolchain-json', JSON.stringify(canonicalToolchain))

  return {
    fingerprint: hash.digest('hex'),
    relCwd,
    repoRoot: canonicalRepoRoot,
    toolchain: canonicalToolchain,
  }
}
