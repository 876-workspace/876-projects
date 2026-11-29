import { readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'

import defaultSignaturesData from './signatures.json' with { type: 'json' }

export const GUARD_CLASSES = ['check', 'test', 'build', 'install'] as const
export type GuardHeavyClass = (typeof GUARD_CLASSES)[number]
export type SignatureCondition = 'repo-wide' | 'multi-source-or-j'

export type HeavySignature = {
  tool: string
  argv: string[]
  class: GuardHeavyClass
  key: string
  when?: SignatureCondition
  disabled?: boolean
}

export type SignatureMatch = {
  jobClass: GuardHeavyClass
  key: string
  tool: string
  signature: HeavySignature
}

export const DEFAULT_SIGNATURES: readonly HeavySignature[] =
  defaultSignaturesData as HeavySignature[]

const REQUIRED_TOOLS = [
  'pnpm',
  'npx',
  'turbo',
  'tsc',
  'cargo',
  'make',
  'go',
  'pytest',
  'mypy',
  'docker',
  'gradle',
  'mvn',
  'npm',
  'pip',
  'uv',
  'poetry',
  'vitest',
  'jest',
  'playwright',
  'pyright',
  'vue-tsc',
  'tsgo',
  'eslint',
  'vite',
  'next',
  'tsup',
  'webpack',
  'cmake',
  'ninja',
  'gcc',
  'g++',
  'clang',
] as const

export const GUARD_TOOLS: readonly string[] = Array.from(
  new Set([
    ...REQUIRED_TOOLS,
    ...DEFAULT_SIGNATURES.map((entry) => entry.tool),
  ])
).sort()

/** Returns the unique tool names covered by the given signature table. */
export function guardTools(
  signatures: readonly HeavySignature[] = DEFAULT_SIGNATURES
): string[] {
  return Array.from(
    new Set([
      ...REQUIRED_TOOLS,
      ...signatures.filter((entry) => !entry.disabled).map((entry) => entry.tool),
    ])
  ).sort()
}

export const HEAVY_KEY_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9:._/-]{0,119}$/

/** Sanitize a rendered key to the queue key regex (e.g. `@876/api` -> `876-api`). */
export function sanitizeHeavyKey(raw: string): string {
  const normalized = raw
    .replace(/[^a-zA-Z0-9:._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/:+/g, ':')
    .replace(/(?:-:|:)+/g, ':')
    .replace(/:[._-]+/g, ':')
    .replace(/^[^a-zA-Z0-9]+/, '')
    .replace(/[-:.]+$/, '')
  const bounded = normalized.slice(0, 120).replace(/[-:.]+$/, '')
  if (!bounded || !HEAVY_KEY_PATTERN.test(bounded)) return 'heavy'
  return bounded
}

function isSignatureCondition(value: unknown): value is SignatureCondition {
  return value === 'repo-wide' || value === 'multi-source-or-j'
}

function validateSignatureRow(row: unknown, index: number): HeavySignature {
  if (!row || typeof row !== 'object' || Array.isArray(row)) {
    throw new Error(`Invalid signature entry at index ${index}: expected object.`)
  }
  const entry = row as Record<string, unknown>
  if (typeof entry.tool !== 'string' || !entry.tool.trim()) {
    throw new Error(`Invalid signature entry at index ${index}: missing tool.`)
  }
  if (
    !Array.isArray(entry.argv) ||
    entry.argv.some((token) => typeof token !== 'string' || !token.length)
  ) {
    throw new Error(
      `Invalid signature entry at index ${index}: argv must be a string array.`
    )
  }
  const disabled = entry.disabled === true
  if (entry.disabled !== undefined && typeof entry.disabled !== 'boolean') {
    throw new Error(
      `Invalid signature entry at index ${index}: disabled must be boolean.`
    )
  }
  const jobClass =
    typeof entry.class === 'string' &&
    (GUARD_CLASSES as readonly string[]).includes(entry.class)
      ? (entry.class as GuardHeavyClass)
      : undefined
  if (!disabled && !jobClass) {
    throw new Error(
      `Invalid signature entry at index ${index}: class must be check, test, build or install.`
    )
  }
  if (!disabled && (typeof entry.key !== 'string' || !entry.key.trim())) {
    throw new Error(`Invalid signature entry at index ${index}: missing key.`)
  }
  if (entry.when !== undefined && !isSignatureCondition(entry.when)) {
    throw new Error(
      `Invalid signature entry at index ${index}: unsupported condition.`
    )
  }
  return {
    tool: entry.tool.trim(),
    argv: [...entry.argv],
    class: jobClass ?? 'check',
    key: typeof entry.key === 'string' && entry.key.trim() ? entry.key.trim() : `${entry.tool.trim()}:{cwd}`,
    ...(entry.when ? { when: entry.when } : {}),
    ...(entry.disabled !== undefined ? { disabled: entry.disabled } : {}),
  }
}

function rowIdentity(row: Pick<HeavySignature, 'tool' | 'argv' | 'when'>): string {
  return JSON.stringify([row.tool, row.argv, row.when ?? null])
}

/** Merge user override/extension rows on top of defaults (specific overrides win). */
export function mergeSignatures(
  defaults: readonly HeavySignature[],
  overrides: readonly HeavySignature[],
  replace = false
): HeavySignature[] {
  const combined = replace
    ? overrides.filter((row) => !row.disabled)
    : (() => {
        const overrideMap = new Map<string, HeavySignature>()
        for (const row of overrides) overrideMap.set(rowIdentity(row), row)
        const base = defaults.filter((row) => !overrideMap.has(rowIdentity(row)))
        return [...overrides, ...base].filter((row) => !row.disabled)
      })()
  return combined.sort((a, b) => b.argv.length - a.argv.length)
}

export const userSignaturesPath = (homeDir: string) =>
  join(homeDir, '.876', 'heavy-signatures.json')

/**
 * Load default signatures merged with `~/.876/heavy-signatures.json`.
 * Throws on unreadable or malformed user signature files so callers can fail open.
 */
export async function loadSignatures(homeDir?: string): Promise<HeavySignature[]> {
  if (!homeDir) return mergeSignatures(DEFAULT_SIGNATURES, [])
  const file = userSignaturesPath(homeDir)
  let raw: string
  try {
    raw = await readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return mergeSignatures(DEFAULT_SIGNATURES, [])
    }
    throw new Error(
      `Cannot read ${file}: ${error instanceof Error ? error.message : String(error)}`
    )
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (error) {
    throw new Error(
      `Invalid JSON in ${file}: ${error instanceof Error ? error.message : String(error)}`
    )
  }
  let rowsInput: unknown
  let replace = false
  if (Array.isArray(parsed)) {
    rowsInput = parsed
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>
    if (obj.replace !== undefined && typeof obj.replace !== 'boolean') {
      throw new Error(`Invalid replace flag in ${file}.`)
    }
    replace = obj.replace === true
    rowsInput = obj.signatures ?? obj.rows
  }
  if (!Array.isArray(rowsInput)) {
    throw new Error(
      `Invalid ${file}: expected a signature array or { signatures: [...] }.`
    )
  }
  const overrides = rowsInput.map((row, index) => validateSignatureRow(row, index))
  return mergeSignatures(DEFAULT_SIGNATURES, overrides, replace)
}

/** Load signatures while falling back to defaults + returning a warning if invalid. */
export async function tryLoadSignatures(homeDir?: string): Promise<{
  signatures: HeavySignature[]
  warning: string | null
}> {
  try {
    return { signatures: await loadSignatures(homeDir), warning: null }
  } catch (error) {
    return {
      signatures: mergeSignatures(DEFAULT_SIGNATURES, []),
      warning: error instanceof Error ? error.message : String(error),
    }
  }
}

const TSC_VALUE_FLAGS: ReadonlySet<string> = new Set([
  '-p',
  '--project',
  '--outDir',
  '--outFile',
  '--rootDir',
  '--tsBuildInfoFile',
  '--target',
  '--module',
  '--moduleResolution',
  '--jsx',
  '--lib',
  '--types',
  '--typeRoots',
  '--baseUrl',
])

const VALUE_FLAGS_BY_TOOL: Record<string, ReadonlySet<string>> = {
  pnpm: new Set([
    '-F',
    '--filter',
    '--filter-prod',
    '-C',
    '--dir',
    '--loglevel',
    '--store-dir',
    '--cache-dir',
    '--virtual-store-dir',
    '--modules-dir',
    '--reporter',
    '--config',
    '--network-concurrency',
    '--child-concurrency',
    '--workspace-concurrency',
  ]),
  npm: new Set([
    '-C',
    '--prefix',
    '-w',
    '--workspace',
    '--loglevel',
    '--registry',
    '--cache',
    '--userconfig',
  ]),
  npx: new Set([
    '-p',
    '--package',
    '-c',
    '--call',
    '--cache',
    '--userconfig',
    '-w',
    '--workspace',
  ]),
  turbo: new Set([
    '-F',
    '--filter',
    '--cwd',
    '--concurrency',
    '--cache-dir',
    '--env-mode',
    '--framework-inference',
    '--output-logs',
    '--log-order',
    '--log-prefix',
    '--token',
    '--team',
    '--api',
  ]),
  tsc: TSC_VALUE_FLAGS,
  // tsgo (TypeScript's native compiler) takes tsc's flags.
  tsgo: TSC_VALUE_FLAGS,
  'vue-tsc': new Set([
    '-p',
    '--project',
    '--outDir',
    '--outFile',
    '--rootDir',
    '--tsBuildInfoFile',
    '--target',
    '--module',
    '--moduleResolution',
  ]),
  docker: new Set([
    '-H',
    '--host',
    '-c',
    '--context',
    '--config',
    '-l',
    '--log-level',
    '-f',
    '--file',
    '-p',
    '--project-name',
    '--env-file',
    '--profile',
    '--project-directory',
    '--ansi',
    '--progress',
    '-t',
    '--tag',
    '--target',
    '--platform',
    '--build-arg',
  ]),
  cargo: new Set([
    '-p',
    '--package',
    '--manifest-path',
    '--target',
    '--target-dir',
    '--color',
    '-j',
    '--jobs',
    '-Z',
    '-F',
    '--features',
    '--profile',
  ]),
  go: new Set(['-C', '-mod', '-tags', '-p', '-o']),
  cmake: new Set([
    '-S',
    '-B',
    '-G',
    '-A',
    '-T',
    '-C',
    '-D',
    '-j',
    '--parallel',
    '--target',
    '--config',
    '--preset',
  ]),
  make: new Set([
    '-C',
    '-f',
    '--file',
    '--makefile',
    '-j',
    '--jobs',
    '-I',
    '--include-dir',
    '-o',
    '--old-file',
    '-W',
    '--what-if',
    '--eval',
    '-l',
    '--load-average',
  ]),
  ninja: new Set(['-C', '-f', '-j', '-k', '-l', '-d', '-t', '-w']),
  mvn: new Set(['-f', '--file', '-pl', '--projects', '-P', '-D', '-T', '--threads', '-s', '--settings']),
  gradle: new Set([
    '-p',
    '--project-dir',
    '-b',
    '--build-file',
    '-c',
    '--settings-file',
    '--max-workers',
    '-D',
    '-P',
    '-I',
    '--init-script',
  ]),
  pip: new Set([
    '--python',
    '-r',
    '--requirement',
    '-c',
    '--constraint',
    '-e',
    '--editable',
    '-t',
    '--target',
    '-i',
    '--index-url',
    '--extra-index-url',
    '--find-links',
    '-f',
  ]),
  pip3: new Set([
    '--python',
    '-r',
    '--requirement',
    '-c',
    '--constraint',
    '-e',
    '--editable',
    '-t',
    '--target',
    '-i',
    '--index-url',
    '--extra-index-url',
    '--find-links',
    '-f',
  ]),
  uv: new Set(['--directory', '--project', '--python', '-p', '--index-url', '--extra-index-url', '--config-file']),
  poetry: new Set(['-C', '--directory', '--with', '--without', '--only', '--extras', '-E']),
  playwright: new Set(['-c', '--config', '--project', '-g', '--grep', '--workers', '-j', '--reporter', '--output']),
  vitest: new Set(['-c', '--config', '-r', '--root', '--dir', '--project', '--maxWorkers', '-w', '-t', '--testNamePattern', '--reporter', '--environment', '--pool']),
  jest: new Set(['-c', '--config', '--projects', '--maxWorkers', '-w', '-t', '--testNamePattern', '--reporters', '--env']),
  eslint: new Set([
    '-c',
    '--config',
    '--ext',
    '-f',
    '--format',
    '-o',
    '--output-file',
    '--ignore-path',
    '--resolve-plugins-relative-to',
    '--rulesdir',
    '--max-warnings',
    '--parser',
    '--parser-options',
    '--plugin',
    '--rule',
    '--env',
    '--global',
    '--cache-location',
  ]),
  gcc: new Set([
    '-o',
    '-I',
    '-L',
    '-l',
    '-D',
    '-U',
    '-include',
    '-isystem',
    '-imacros',
    '-iquote',
    '-idirafter',
    '-x',
    '-std',
    '-MF',
    '-MT',
    '-MQ',
    '-arch',
    '-target',
    '-B',
    '-specs',
    '-Xclang',
    '-Xlinker',
    '--param',
    '-T',
    '-u',
  ]),
  'g++': new Set([
    '-o',
    '-I',
    '-L',
    '-l',
    '-D',
    '-U',
    '-include',
    '-isystem',
    '-imacros',
    '-iquote',
    '-idirafter',
    '-x',
    '-std',
    '-MF',
    '-MT',
    '-MQ',
    '-arch',
    '-target',
    '-B',
    '-specs',
    '-Xclang',
    '-Xlinker',
    '--param',
    '-T',
    '-u',
  ]),
  clang: new Set([
    '-o',
    '-I',
    '-L',
    '-l',
    '-D',
    '-U',
    '-include',
    '-isystem',
    '-imacros',
    '-iquote',
    '-idirafter',
    '-x',
    '-std',
    '-MF',
    '-MT',
    '-MQ',
    '-arch',
    '-target',
    '-B',
    '-specs',
    '-Xclang',
    '-Xlinker',
    '--param',
    '-T',
    '-u',
  ]),
  mypy: new Set(['-p', '--package', '-m', '--module', '-c', '--command', '--config-file', '--python-version', '--cache-dir']),
  pyright: new Set(['-p', '--project', '--pythonversion', '--pythonplatform', '--typeshedpath', '--venvpath']),
}

const VERBOSE_NOT_VERSION_TOOLS = new Set([
  'pytest',
  'cargo',
  'go',
  'gcc',
  'g++',
  'clang',
  'mvn',
  'gradle',
  'pip',
  'pip3',
  'uv',
  'poetry',
])

const QUERY_ONLY_FLAGS_BY_TOOL: Record<string, ReadonlySet<string>> = {
  tsc: new Set(['--init', '--showConfig']),
  tsgo: new Set(['--init', '--showConfig']),
  'vue-tsc': new Set(['--init', '--showConfig']),
  eslint: new Set(['--print-config']),
  jest: new Set(['--listTests', '--showConfig']),
  pytest: new Set(['--collect-only', '--fixtures']),
}

function takesFlagValue(tool: string, flag: string): boolean {
  if (flag.includes('=')) return false
  return VALUE_FLAGS_BY_TOOL[tool]?.has(flag) ?? false
}

function isQueryInvocation(tool: string, args: readonly string[]): boolean {
  let activeTool = tool
  for (let index = 0; index < args.length; index++) {
    const token = args[index]!
    if (token === '--') continue
    if (token === '--version' || token === '--help' || token === '-h' || token === '-V') {
      return true
    }
    if (token === '-v' && !VERBOSE_NOT_VERSION_TOOLS.has(activeTool)) {
      return true
    }
    if (QUERY_ONLY_FLAGS_BY_TOOL[activeTool]?.has(token)) {
      return true
    }
    if (activeTool === 'vitest' && token === 'list') return true
    if (token.startsWith('-')) {
      if (takesFlagValue(activeTool, token) && index + 1 < args.length) index++
      continue
    }
    if (VALUE_FLAGS_BY_TOOL[token]) activeTool = token
  }
  return false
}

function matchPatternArgv(
  tool: string,
  args: readonly string[],
  pattern: readonly string[]
): { matchedTokens: string[]; remainingArgs: string[] } | null {
  let argIndex = 0
  let activeTool = tool
  const matchedTokens: string[] = []
  for (const part of pattern) {
    const alternatives = part.split('|')
    const expectFlag = alternatives.every((alt) => alt.startsWith('-'))
    let matched = false
    while (argIndex < args.length) {
      const token = args[argIndex]!
      if (expectFlag) {
        if (alternatives.includes(token)) {
          matchedTokens.push(token)
          argIndex++
          matched = true
          break
        }
        if (token === '--') return null
        if (token.startsWith('-')) {
          if (takesFlagValue(activeTool, token) && argIndex + 1 < args.length) {
            argIndex += 2
          } else {
            argIndex++
          }
          continue
        }
        return null
      }
      if (token === '--') {
        argIndex++
        continue
      }
      if (token.startsWith('-') || (activeTool === 'cargo' && token.startsWith('+'))) {
        if (takesFlagValue(activeTool, token) && argIndex + 1 < args.length) {
          argIndex += 2
        } else {
          argIndex++
        }
        continue
      }
      if (alternatives.includes(token)) {
        matchedTokens.push(token)
        argIndex++
        if (VALUE_FLAGS_BY_TOOL[token]) activeTool = token
        matched = true
        break
      }
      return null
    }
    if (!matched) return null
  }
  return { matchedTokens, remainingArgs: args.slice(argIndex) }
}

const CODE_FILE_EXTENSION = /\.[a-zA-Z0-9]{1,8}$/
const C_SOURCE_EXTENSION = /\.(?:c|cc|cpp|cxx|C|m|mm|s|S|i|ii)$/

function isRepoWideEslint(args: readonly string[]): boolean {
  const targets: string[] = []
  let stopFlags = false
  for (let index = 0; index < args.length; index++) {
    const token = args[index]!
    if (!stopFlags && token === '--') {
      stopFlags = true
      continue
    }
    if (!stopFlags && token.startsWith('-')) {
      if (takesFlagValue('eslint', token) && index + 1 < args.length) index++
      continue
    }
    targets.push(token)
  }
  if (targets.length === 0) return true
  return targets.some((target) => {
    const cleaned = target.replace(/\/+$/, '') || '.'
    if (cleaned === '.' || cleaned === '..' || /[*?]/.test(cleaned)) return true
    return !CODE_FILE_EXTENSION.test(basename(cleaned))
  })
}

function isMultiSourceOrJobs(tool: string, args: readonly string[]): boolean {
  let sources = 0
  let stopFlags = false
  for (let index = 0; index < args.length; index++) {
    const token = args[index]!
    if (!stopFlags && token === '--') {
      stopFlags = true
      continue
    }
    if (!stopFlags && (/^-j(?:\d+)?$/.test(token) || token === '--jobs' || token.startsWith('--jobs='))) {
      return true
    }
    if (!stopFlags && token.startsWith('-')) {
      if (takesFlagValue(tool, token) && index + 1 < args.length) index++
      continue
    }
    if (C_SOURCE_EXTENSION.test(token)) {
      sources++
      if (sources >= 2) return true
    }
  }
  return false
}

function matchesCondition(
  condition: SignatureCondition | undefined,
  tool: string,
  remainingArgs: readonly string[]
): boolean {
  if (!condition) return true
  if (condition === 'repo-wide') return isRepoWideEslint(remainingArgs)
  if (condition === 'multi-source-or-j') return isMultiSourceOrJobs(tool, remainingArgs)
  return false
}

function normalizeProjectArg(raw: string): string {
  const trimmed = raw.trim().replace(/^\.\//, '')
  if (!trimmed || trimmed === 'tsconfig.json') return ''
  return trimmed.replace(/\/tsconfig\.json$/, '')
}

function extractFilterValue(
  tool: string,
  args: readonly string[],
  matchedTokens: readonly string[],
  remainingArgs: readonly string[]
): string {
  const filters: string[] = []
  const projectCapable = new Set([
    'tsc',
    'tsgo',
    'vue-tsc',
    'mypy',
    'cargo',
    'playwright',
    'vitest',
    'uv',
    'gradle',
    'pyright',
  ])
  const dirCapable = new Set(['pnpm', 'npm', 'make', 'go', 'poetry', 'ninja'])
  let activeTool = tool
  for (let index = 0; index < args.length; index++) {
    const token = args[index]!
    if (token === '--') continue
    if (!token.startsWith('-')) {
      if (matchedTokens.includes(token) && VALUE_FLAGS_BY_TOOL[token]) {
        activeTool = token
      }
      continue
    }
    const eqIndex = token.indexOf('=')
    const flag = eqIndex >= 0 ? token.slice(0, eqIndex) : token
    const inlineValue = eqIndex >= 0 ? token.slice(eqIndex + 1) : undefined
    const nextValue = () => {
      if (inlineValue !== undefined) return inlineValue
      if (index + 1 < args.length) {
        index++
        return args[index]!
      }
      return ''
    }
    if (flag === '--filter' || flag === '-F') {
      const value = nextValue().trim()
      if (value) filters.push(value)
      continue
    }
    if (
      (flag === '-p' || flag === '--project' || flag === '--package' || flag === '--project-dir') &&
      (projectCapable.has(activeTool) ||
        (activeTool === 'docker' && matchedTokens.includes('compose')))
    ) {
      const normalized = normalizeProjectArg(nextValue())
      if (normalized) filters.push(normalized)
      continue
    }
    if ((flag === '-pl' || flag === '--projects') && activeTool === 'mvn') {
      const value = nextValue().trim()
      if (value) filters.push(value)
      continue
    }
    if ((flag === '-C' || flag === '--dir') && dirCapable.has(activeTool)) {
      const normalized = normalizeProjectArg(nextValue())
      if (normalized) filters.push(normalized)
      continue
    }
    if (inlineValue === undefined && takesFlagValue(activeTool, flag) && index + 1 < args.length) {
      index++
    }
  }
  if (!filters.length && (activeTool === 'tsc' || activeTool === 'tsgo' || activeTool === 'vue-tsc')) {
    const hasBuildMode = remainingArgs.includes('-b') || remainingArgs.includes('--build')
    if (hasBuildMode) {
      const firstPositional = remainingArgs.find((arg) => !arg.startsWith('-'))
      const normalized = firstPositional ? normalizeProjectArg(firstPositional) : ''
      if (normalized) filters.push(normalized)
    }
  }
  return Array.from(new Set(filters)).join('-')
}

function renderKeyTemplate(
  template: string,
  tool: string,
  args: readonly string[],
  matchedTokens: readonly string[],
  remainingArgs: readonly string[],
  cwd: string
): string {
  const filter = extractFilterValue(tool, args, matchedTokens, remainingArgs)
  const cwdName = basename(cwd) || 'root'
  const withTokens = template.replace(/\{(\d+)\}/g, (_, idx) => matchedTokens[Number(idx)] ?? '')
  const resolved = withTokens.replace(/\{([a-zA-Z0-9_|]+)\}/g, (_, choices: string) => {
    for (const choice of choices.split('|')) {
      if (choice === 'filter' && filter) return filter
      if (choice === 'cwd' && cwdName) return cwdName
    }
    return cwdName
  })
  return sanitizeHeavyKey(resolved)
}

/**
 * Match a guard tool name and its argument list (`process.argv.slice(2)`) against
 * the signature table. Returns null for non-heavy commands or query flags.
 */
export function matchToolArgs(
  tool: string,
  args: readonly string[],
  options: { cwd?: string; signatures?: readonly HeavySignature[] } = {}
): SignatureMatch | null {
  const normalizedTool = basename(tool)
  if (!normalizedTool) return null
  if (isQueryInvocation(normalizedTool, args)) return null
  const signatures = options.signatures ?? DEFAULT_SIGNATURES
  const cwd = options.cwd ?? process.cwd()
  for (const row of signatures) {
    if (row.disabled || row.tool !== normalizedTool) continue
    const matched = matchPatternArgv(normalizedTool, args, row.argv)
    if (!matched) continue
    if (!matchesCondition(row.when, normalizedTool, matched.remainingArgs)) continue
    return {
      jobClass: row.class,
      key: renderKeyTemplate(row.key, normalizedTool, args, matched.matchedTokens, matched.remainingArgs, cwd),
      tool: normalizedTool,
      signature: row,
    }
  }
  return null
}

const NODE_INTERPRETERS = new Set(['node', 'nodejs', 'bun', 'deno'])
const PYTHON_INTERPRETERS = /^python(?:\d+(?:\.\d+)*)?$/
const NODE_VALUE_FLAGS = new Set([
  '-r',
  '--require',
  '--import',
  '--loader',
  '--experimental-loader',
  '--conditions',
  '-C',
  '--max-old-space-size',
])
const PYTHON_VALUE_FLAGS = new Set(['-W', '-X'])
const PACKAGE_DIR_TOOL = /[\\/]node_modules[\\/](?:tsup|webpack-cli|webpack|vitest|jest|playwright|vite|next|eslint|pyright|vue-tsc|turbo|pnpm)[\\/]/

function unwrapInterpreterArgv(argv: readonly string[]): {
  tool: string
  args: readonly string[]
} | null {
  if (!argv.length || !argv[0]) return null
  const own = basename(argv[0])
  if (NODE_INTERPRETERS.has(own)) {
    for (let index = 1; index < argv.length; index++) {
      const token = argv[index]!
      if (token === '-e' || token === '--eval' || token === '-p' || token === '--print') {
        return null
      }
      if (token.startsWith('-')) {
        if (!token.includes('=') && NODE_VALUE_FLAGS.has(token) && index + 1 < argv.length) {
          index++
        }
        continue
      }
      const scriptName = basename(token).replace(/\.(?:m?js|cjs|ts|mts|cts)$/, '')
      if (GUARD_TOOLS.includes(scriptName)) {
        return { tool: scriptName, args: argv.slice(index + 1) }
      }
      const pkgMatch = PACKAGE_DIR_TOOL.exec(token)
      if (pkgMatch) {
        const segment = token.slice(token.lastIndexOf('node_modules') + 'node_modules'.length + 1)
        const pkg = segment.split(/[\\/]/)[0]
        const tool = pkg === 'webpack-cli' ? 'webpack' : pkg
        if (tool) return { tool, args: argv.slice(index + 1) }
      }
      return { tool: scriptName || own, args: argv.slice(index + 1) }
    }
    return null
  }
  if (PYTHON_INTERPRETERS.test(own)) {
    for (let index = 1; index < argv.length; index++) {
      const token = argv[index]!
      if (token === '-c') return null
      if (token === '-m' && index + 1 < argv.length) {
        return { tool: argv[index + 1]!, args: argv.slice(index + 2) }
      }
      if (token.startsWith('-')) {
        if (!token.includes('=') && PYTHON_VALUE_FLAGS.has(token) && index + 1 < argv.length) {
          index++
        }
        continue
      }
      const scriptName = basename(token).replace(/\.py$/, '')
      return { tool: scriptName || own, args: argv.slice(index + 1) }
    }
    return null
  }
  return { tool: own, args: argv.slice(1) }
}

/**
 * Match a raw process argv array (including executable at index 0 and interpreter
 * wrappers such as `node .../tsc` or `python3 -m pytest`).
 */
export function matchCommandArgv(
  argv: readonly string[],
  options: { cwd?: string; signatures?: readonly HeavySignature[] } = {}
): SignatureMatch | null {
  const unwrapped = unwrapInterpreterArgv(argv)
  if (!unwrapped) return null
  return matchToolArgs(unwrapped.tool, unwrapped.args, options)
}

/** Split a shell-like command line string into argv tokens respecting quotes. */
export function parseCommandString(commandLine: string): string[] {
  const tokens: string[] = []
  let current = ''
  let quote: '"' | "'" | null = null
  let hasToken = false
  for (let index = 0; index < commandLine.length; index++) {
    const ch = commandLine[index]!
    if (quote) {
      if (ch === '\\' && quote === '"' && index + 1 < commandLine.length) {
        current += commandLine[++index]
      } else if (ch === quote) {
        quote = null
      } else {
        current += ch
      }
      hasToken = true
      continue
    }
    if (ch === '\\' && index + 1 < commandLine.length) {
      current += commandLine[++index]
      hasToken = true
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      hasToken = true
      continue
    }
    if (/\s/.test(ch)) {
      if (hasToken) {
        tokens.push(current)
        current = ''
        hasToken = false
      }
      continue
    }
    current += ch
    hasToken = true
  }
  if (hasToken) tokens.push(current)
  return tokens
}

/** Match a command line string (e.g. from `/proc/<pid>/cmdline`) against signatures. */
export function matchCommandLine(
  commandLine: string,
  options: { cwd?: string; signatures?: readonly HeavySignature[] } = {}
): SignatureMatch | null {
  return matchCommandArgv(parseCommandString(commandLine), options)
}
