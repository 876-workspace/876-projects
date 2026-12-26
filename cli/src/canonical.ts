import {
  accessSync,
  constants,
  existsSync,
  readFileSync,
  realpathSync,
  statSync,
} from 'node:fs'
import { delimiter, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Canonical 876 Projects MCP server descriptor: the 876-owned source of
 * truth that harness adapters reconcile against. This is NOT a harness
 * configuration file; adapters translate it into each harness's native
 * registration format during `eight76 mcp sync`.
 */
export const PROJECTS_MCP_SERVER_NAME = '876-projects'
export const PROJECTS_MCP_BINARY = '876-projects-mcp'
export const PROJECTS_MCP_PACKAGE = '@876/projects-mcp'

export interface CanonicalMcpServer {
  name: string
  transport: 'stdio'
  command: string
  args: string[]
  /** Working directory note; resolved against the target checkout at sync. */
  cwdNote: string
}

export interface McpLaunch {
  command: string
  args: string[]
}

/** First executable `name` on PATH, as an absolute path. */
export function findOnPath(
  name: string,
  path = process.env.PATH ?? ''
): string | null {
  for (const dir of path.split(delimiter)) {
    if (!dir) continue
    const candidate = join(dir, name)
    try {
      accessSync(candidate, constants.X_OK)
      return candidate
    } catch {
      // not here
    }
  }
  return null
}

/**
 * Root of the 876 Projects checkout this CLI build runs from, if any. The
 * bundle sits in `cli/dist/` or, resolved through the dist symlink, in
 * `cli/.builds/<build>/`, so look a few levels up.
 */
function ownCheckoutRoot(): string | null {
  try {
    let dir = dirname(fileURLToPath(import.meta.url))
    for (let depth = 0; depth < 4; depth++) {
      dir = resolve(dir, '..')
      if (existsSync(join(dir, 'mcp', 'package.json'))) return dir
    }
    return null
  } catch {
    return null
  }
}

/** The line an installed agent-tools wrapper records its checkout on. */
export const WRAPPER_CHECKOUT_LINE = /^recorded=['"](\/[^'"\n]+)['"]$/m

/** The path with its symlinks followed, as far as it exists. */
export function resolvedPath(path: string): string {
  try {
    return realpathSync(path)
  } catch {
    return resolve(path)
  }
}

/**
 * The checkout an installed agent-tools wrapper records at install time, or
 * null for a launcher that records none. Inspects the script as data: never
 * execute a harness configuration to probe it.
 */
export function wrapperCheckout(path: string): string | null {
  try {
    const stat = statSync(path)
    if (!stat.isFile() || stat.size > 65536) return null
    const script = readFileSync(path, 'utf8')
    if (!script.includes('$repo/')) return null
    return WRAPPER_CHECKOUT_LINE.exec(script)?.[1] ?? null
  } catch {
    // An opaque launcher has no recorded checkout we can verify.
    return null
  }
}

export function wrapperLaunchProblem(
  command: string,
  env: NodeJS.ProcessEnv = process.env
): string | null {
  const path =
    command === PROJECTS_MCP_BINARY ? findOnPath(command, env.PATH) : command
  if (!path || !path.endsWith('/' + PROJECTS_MCP_BINARY)) return null
  const recorded = wrapperCheckout(path)
  if (!recorded) return null
  const root = resolve(env.PROJECTS_REPO_DIR || recorded)
  const target = join(root, 'mcp', 'dist', 'index.js')
  if (!existsSync(target)) return `${path} starts a missing build at ${target}`
  const current = ownCheckoutRoot()
  if (current && resolvedPath(root) !== resolvedPath(current))
    return `${path} starts ${target} but eight76 runs from ${current}`
  return null
}

/** Absolute launch of a checkout's built server. */
export function checkoutMcpLaunch(repoRoot: string): McpLaunch {
  return {
    command: process.execPath,
    args: [
      '--conditions=react-server',
      join(repoRoot, 'mcp', 'dist', 'index.js'),
    ],
  }
}

/**
 * The launch every harness registers. It must start the server from any
 * working directory, because harnesses spawn MCP servers in whatever folder
 * the session opened (a workspace-relative `pnpm --filter` silently fails
 * everywhere else). Order: `EIGHT76_MCP_COMMAND` (whitespace-separated),
 * an installed `876-projects-mcp` binary, the checkout this CLI runs from,
 * then the published package through npx.
 */
export function resolveMcpLaunch(
  env: NodeJS.ProcessEnv = process.env
): McpLaunch {
  const override = env.EIGHT76_MCP_COMMAND?.trim().split(/\s+/)
  if (override?.[0]) return { command: override[0], args: override.slice(1) }
  const binary = findOnPath(PROJECTS_MCP_BINARY, env.PATH)
  if (binary && !wrapperLaunchProblem(binary, env))
    return { command: binary, args: [] }
  const root = ownCheckoutRoot()
  if (root && existsSync(join(root, 'mcp', 'dist', 'index.js')))
    return checkoutMcpLaunch(root)
  return { command: 'npx', args: ['-y', PROJECTS_MCP_PACKAGE] }
}

const launch = resolveMcpLaunch()

export const CANONICAL_PROJECTS_MCP: CanonicalMcpServer = {
  name: PROJECTS_MCP_SERVER_NAME,
  transport: 'stdio',
  command: launch.command,
  args: launch.args,
  cwdNote: 'Absolute launch; works from any working directory.',
}
