import { spawn } from 'node:child_process'
import { dirname, join } from 'node:path'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'

import { PROJECTS_MCP_SERVER_NAME } from '../canonical.js'
import type { HostEnvironment } from '../env.js'
import type { HarnessId } from '../harness.js'
import { findBinary, fileExists, readTextFile } from '../harnesses/shared.js'

export interface McpLoadResult {
  /** `loaded`: the harness itself lists the server as usable. */
  state: 'loaded' | 'not-loaded' | 'unverified'
  reason: string
}

export interface McpLoadProbe {
  /** Arguments of the harness's own MCP listing command. */
  args: string[]
  /** Extra environment, e.g. a second Claude account. */
  env?: Record<string, string>
}

interface Listing {
  args: string[]
  binaries?: string[]
  /**
   * The harness answers from a shared background server whose per-directory
   * instance starts on first use: run from the home directory and ask again
   * while it still reports no servers or a pending one.
   */
  settles?: boolean
}

/** Harness MCP listing commands; a harness absent here cannot be asked. */
const LISTING: Partial<Record<HarnessId, Listing>> = {
  claude: { args: ['mcp', 'list'] },
  codex: { args: ['mcp', 'list'] },
  // OpenCode prints "No MCP servers configured", then `○ <name>  pending`,
  // for a directory its server has not started yet.
  opencode: { args: ['mcp', 'list'], settles: true },
  agy: { args: ['mcp', 'list'] },
  grok: { args: ['mcp', 'list'] },
  'command-code': { args: ['mcp', 'list'] },
  // `hermes-agent` and `hermes-acp` are wrappers; the `hermes` CLI owns `mcp`.
  hermes: { args: ['mcp', 'list'], binaries: ['hermes'] },
}

/** Hermes wrapper scripts installed instead of the `hermes` CLI itself. */
const HERMES_WRAPPERS = ['hermes-agent', 'hermes-acp']

const BAD =
  /needs authentication|failed|error|disabled|unreachable|not connected|✗|×/i

const PENDING = /\bpending\b|\bconnecting\b|\bstarting\b/i

/** Attempts and pause for a listing that `settles`. */
const SETTLE_ATTEMPTS = 4
const SETTLE_PAUSE_MS = 2_000

/** Status marks some harnesses print before each server, e.g. OpenCode's `✓`. */
const STATUS_MARK = /^[✓✔√●○•✗✘×!*-]\s+/u

function isServerLine(entry: string, serverName: string): boolean {
  const text = entry.trim().replace(STATUS_MARK, '')
  if (!text.startsWith(serverName)) return false
  // `876-projects-dev` is a different server than `876-projects`.
  return !/^[\w-]/.test(text.slice(serverName.length))
}

/** Read a harness's MCP listing and say whether the server is usable. */
export function interpretListing(
  output: string,
  serverName: string
): McpLoadResult {
  const line = output
    .split(/\r?\n/)
    .find((entry) => isServerLine(entry, serverName))
  if (!line) {
    return /no mcp servers/i.test(output)
      ? { state: 'not-loaded', reason: 'harness reports no MCP servers' }
      : { state: 'not-loaded', reason: `${serverName} is not in its list` }
  }
  if (BAD.test(line))
    return { state: 'not-loaded', reason: line.trim().slice(0, 200) }
  if (PENDING.test(line))
    return {
      state: 'unverified',
      reason: `still starting: ${line.trim().slice(0, 180)}`,
    }
  return { state: 'loaded', reason: line.trim().slice(0, 200) }
}

/** Longest a harness may take to list its MCP servers before doctor gives up. */
export const MCP_LISTING_TIMEOUT_MS = 10_000

/**
 * Switches off the update checks harness CLIs run at startup: they reach the
 * npm registry and stall a listing when it is slow.
 */
const QUIET_PROBE_ENV = {
  NO_UPDATE_NOTIFIER: '1',
  NPM_CONFIG_UPDATE_NOTIFIER: 'false',
  DISABLE_AUTOUPDATER: '1',
  OPENCODE_DISABLE_AUTOUPDATE: 'true',
}

export interface ListingResult {
  ok: boolean
  output: string
  timedOut?: boolean
}

/**
 * Runs one listing command. The deadline kills the whole process group and
 * settles at once: a shim that leaves a grandchild holding the output pipes
 * would otherwise keep a plain `execFile` waiting long after its timeout.
 */
export function runListing(
  command: string,
  args: string[],
  env: Record<string, string | undefined>,
  cwd?: string,
  timeoutMs = MCP_LISTING_TIMEOUT_MS
): Promise<ListingResult> {
  return new Promise((resolve) => {
    let output = ''
    let settled = false
    const finish = (result: ListingResult) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({
        ...result,
        output: output.replace(/\u001b\[[0-9;]*m/g, ''),
      })
    }
    const child = spawn(command, args, {
      env: { ...QUIET_PROBE_ENV, ...env },
      cwd,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const timer = setTimeout(() => {
      try {
        if (child.pid) process.kill(-child.pid, 'SIGKILL')
      } catch {
        child.kill('SIGKILL')
      }
      finish({ ok: false, output, timedOut: true })
    }, timeoutMs)
    timer.unref?.()
    const collect = (chunk: Buffer) => {
      if (output.length < 1 << 20) output += chunk.toString()
    }
    child.stdout?.on('data', collect)
    child.stderr?.on('data', collect)
    child.on('error', () => finish({ ok: false, output }))
    child.on('close', (code) => finish({ ok: code === 0, output }))
  })
}

export interface McpLoadAccount extends McpLoadResult {
  /** Which login the answer is for: the harness id, or `claude2`. */
  account: string
}

/** Ask one installed harness, per account, whether it loaded the 876 MCP server. */
export async function probeMcpLoadingAccounts(
  env: HostEnvironment,
  id: HarnessId,
  processEnv: Record<string, string | undefined> = process.env,
  runCommand: typeof runListing = runListing,
  pause: (ms: number) => Promise<void> = sleep
): Promise<McpLoadAccount[]> {
  const listing = LISTING[id]
  if (!listing)
    return [
      {
        account: id,
        state: 'unverified',
        reason: 'no non-interactive MCP listing command',
      },
    ]
  const profile = HARNESS_LAUNCH_PROFILES[id]
  const found =
    id === 'hermes'
      ? await findHermesCli(env)
      : await findListingBinary(env, listing.binaries ?? profile.binaries)
  if ('reason' in found)
    return [{ account: id, state: 'unverified', reason: found.reason }]
  const binary = found.binary
  const serverName = profile.mcp?.serverName ?? PROJECTS_MCP_SERVER_NAME
  const probes: { account: string; env: Record<string, string | undefined> }[] =
    [{ account: id, env: processEnv }]
  if (id === 'claude') {
    const second = join(env.homeDir, '.claude-account2')
    if (await fileExists(second))
      probes.push({
        account: 'claude2',
        env: { ...processEnv, CLAUDE_CONFIG_DIR: second },
      })
  }
  const answers: McpLoadAccount[] = []
  const ask = async (
    probeEnv: Record<string, string | undefined>
  ): Promise<McpLoadResult> => {
    const result = await runCommand(
      binary,
      listing.args,
      probeEnv,
      listing.settles ? env.homeDir : undefined
    )
    if (result.timedOut)
      return {
        state: 'unverified',
        reason: `${id} mcp list did not answer within ${MCP_LISTING_TIMEOUT_MS / 1000}s`,
      }
    return result.ok
      ? interpretListing(result.output, serverName)
      : {
          state: 'not-loaded',
          reason:
            `listing failed: ${result.output.trim().split('\n')[0] ?? ''}`.slice(
              0,
              200
            ),
        }
  }
  for (const probe of probes) {
    let verdict = await ask(probe.env)
    for (
      let attempt = 1;
      listing.settles && attempt < SETTLE_ATTEMPTS && unsettled(verdict);
      attempt += 1
    ) {
      await pause(SETTLE_PAUSE_MS)
      verdict = await ask(probe.env)
    }
    answers.push({ account: probe.account, ...verdict })
  }
  return answers
}

/** An answer a starting harness server gives before it has loaded its servers. */
function unsettled(verdict: McpLoadResult): boolean {
  return (
    verdict.reason === 'harness reports no MCP servers' ||
    verdict.reason.startsWith('still starting: ')
  )
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function findListingBinary(
  env: HostEnvironment,
  names: string[]
): Promise<{ binary: string } | { reason: string }> {
  const binary = await findBinary(env, names)
  return binary ? { binary } : { reason: `${names.join(' or ')} not on PATH` }
}

/**
 * Find the `hermes` CLI. Installs often put only the `hermes-agent` and
 * `hermes-acp` wrapper scripts on PATH; each execs a file in the directory
 * that holds the real `hermes` CLI, so the CLI is looked up there.
 */
export async function findHermesCli(
  env: HostEnvironment
): Promise<{ binary: string } | { reason: string }> {
  const direct = await findBinary(env, ['hermes'])
  if (direct) return { binary: direct }
  const wrapper = await findBinary(env, HERMES_WRAPPERS)
  if (!wrapper)
    return { reason: 'hermes, hermes-agent or hermes-acp not on PATH' }
  const name = wrapper.split(/[\\/]/).pop()
  const target = hermesWrapperTarget((await readTextFile(wrapper)) ?? '')
  if (!target)
    return {
      reason: `${name} is on PATH but is not a wrapper script naming the hermes CLI, and hermes is not on PATH`,
    }
  const cli = join(dirname(target), 'hermes')
  if (!(await findBinary({ ...env, pathDirs: [dirname(target)] }, ['hermes'])))
    return {
      reason: `${name} runs ${target}, but the hermes CLI ${cli} is missing`,
    }
  return { binary: cli }
}

/** The absolute program a Hermes wrapper script execs, if it names one. */
export function hermesWrapperTarget(script: string): string | null {
  if (!script.startsWith('#!')) return null
  const match = /^\s*exec\s+("?)(\/[^\s"]+)\1/m.exec(script)
  return match?.[2] ?? null
}

/** One answer for a harness: the worst of its accounts, labelled when not the first. */
export async function probeMcpLoading(
  env: HostEnvironment,
  id: HarnessId,
  processEnv: Record<string, string | undefined> = process.env,
  runCommand: typeof runListing = runListing,
  pause: (ms: number) => Promise<void> = sleep
): Promise<McpLoadResult> {
  const answers = await probeMcpLoadingAccounts(
    env,
    id,
    processEnv,
    runCommand,
    pause
  )
  const worst =
    answers.find((answer) => answer.state === 'not-loaded') ??
    answers.find((answer) => answer.state === 'unverified') ??
    answers[0]!
  return {
    state: worst.state,
    reason:
      worst.account === id ? worst.reason : `${worst.account}: ${worst.reason}`,
  }
}
