import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'

import { PROJECTS_MCP_SERVER_NAME } from '../canonical.js'
import type { HostEnvironment } from '../env.js'
import type { HarnessId } from '../harness.js'
import { findBinary, fileExists } from '../harnesses/shared.js'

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

/** Harness MCP listing commands; a harness absent here cannot be asked. */
const LISTING: Partial<
  Record<HarnessId, { args: string[]; binaries?: string[] }>
> = {
  claude: { args: ['mcp', 'list'] },
  codex: { args: ['mcp', 'list'] },
  opencode: { args: ['mcp', 'list'] },
  agy: { args: ['mcp', 'list'] },
  grok: { args: ['mcp', 'list'] },
  'command-code': { args: ['mcp', 'list'] },
  // `hermes-agent` only runs the agent module; the `hermes` CLI owns `mcp`.
  hermes: { args: ['mcp', 'list'], binaries: ['hermes'] },
}

const BAD =
  /needs authentication|failed|error|disabled|unreachable|not connected|✗|×/i

/** Read a harness's MCP listing and say whether the server is usable. */
export function interpretListing(
  output: string,
  serverName: string
): McpLoadResult {
  const line = output
    .split('\n')
    .find((entry) => entry.trim().startsWith(serverName))
  if (!line) {
    return /no mcp servers/i.test(output)
      ? { state: 'not-loaded', reason: 'harness reports no MCP servers' }
      : { state: 'not-loaded', reason: `${serverName} is not in its list` }
  }
  if (BAD.test(line))
    return { state: 'not-loaded', reason: line.trim().slice(0, 200) }
  return { state: 'loaded', reason: line.trim().slice(0, 200) }
}

function run(
  command: string,
  args: string[],
  env: Record<string, string | undefined>
): Promise<{ ok: boolean; output: string }> {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      { timeout: 30_000, env, maxBuffer: 1 << 20 },
      (error, stdout, stderr) =>
        resolve({
          ok: !error,
          output: `${stdout}${stderr}`.replace(/\u001b\[[0-9;]*m/g, ''),
        })
    )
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
  runCommand: typeof run = run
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
  const binary = await findBinary(env, listing.binaries ?? profile.binaries)
  if (!binary)
    return [
      {
        account: id,
        state: 'unverified',
        reason: `${(listing.binaries ?? profile.binaries).join(' or ')} not on PATH`,
      },
    ]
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
  for (const probe of probes) {
    const result = await runCommand(binary, listing.args, probe.env)
    const verdict = result.ok
      ? interpretListing(result.output, serverName)
      : {
          state: 'not-loaded' as const,
          reason:
            `listing failed: ${result.output.trim().split('\n')[0] ?? ''}`.slice(
              0,
              200
            ),
        }
    answers.push({ account: probe.account, ...verdict })
  }
  return answers
}

/** One answer for a harness: the worst of its accounts, labelled when not the first. */
export async function probeMcpLoading(
  env: HostEnvironment,
  id: HarnessId,
  processEnv: Record<string, string | undefined> = process.env,
  runCommand: typeof run = run
): Promise<McpLoadResult> {
  const answers = await probeMcpLoadingAccounts(env, id, processEnv, runCommand)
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
