import { chmod } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'

import type { HostEnvironment } from '../env.js'
import { syncAllHarnesses } from '../sync.js'
import {
  DEFAULT_PROJECTS_API_URL,
  readCredentials,
  validatePlatformKey,
  writeCredentials,
} from './credentials.js'
import { commandConnect, type ConnectOptions } from './connect.js'
import { inspectAgentToolsBuilds } from '../build-currency.js'
import { renderCheck, runDoctor } from './doctor.js'
import { HOOK_TIMEOUT_SECONDS } from './hook-config.js'
import { HOOK_HARNESSES, type HookHarness } from './hook-normalize.js'
import { runHook } from './hook-run.js'
import {
  detectTargets,
  mcpLaunch,
  resolveCli,
  setupTarget,
  SETUP_TARGETS,
} from './setup.js'

export interface IntegrationIo {
  log(message: string): void
  ask(question: string): Promise<string>
  readStdin(): Promise<string>
  stdinIsTTY: boolean
  env: Record<string, string | undefined>
  fetch?: typeof fetch
  cwd: string
}

export const INTEGRATION_COMMANDS = [
  'login',
  'setup',
  'doctor',
  'hook',
  'connect',
]

/** Margin under the harness hook timeout for process start and exit. */
const HOOK_DEADLINE_MS = (HOOK_TIMEOUT_SECONDS - 3) * 1000

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
function flagAll(args: string[], name: string): string[] {
  const out: string[] = []
  args.forEach((a, i) => {
    if (a === name && args[i + 1]) out.push(args[i + 1]!)
  })
  return out
}

export function defaultIo(
  log: (m: string) => void,
  env: Record<string, string | undefined> = process.env
): IntegrationIo {
  return {
    log,
    env,
    cwd: process.cwd(),
    stdinIsTTY: Boolean(process.stdin.isTTY),
    async ask(question) {
      const rl = createInterface({
        input: process.stdin,
        output: process.stderr,
      })
      try {
        return (await rl.question(question)).trim()
      } finally {
        rl.close()
      }
    },
    async readStdin() {
      const chunks: Buffer[] = []
      for await (const chunk of process.stdin) chunks.push(chunk as Buffer)
      return Buffer.concat(chunks).toString('utf8')
    },
  }
}

function findRepoRoot(from: string): string | null {
  let dir = resolve(from)
  for (;;) {
    if (existsSync(join(dir, 'mcp', 'package.json'))) return dir
    const parent = dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

async function login(args: string[], env: HostEnvironment, io: IntegrationIo) {
  if (args.includes('--help') || args.includes('-h')) {
    io.log(
      'Usage: eight76 login [--key <key>|-] [--org <id>] [--project <key>] [--user <id>] [--url <origin>]'
    )
    io.log(
      '  --url <origin>  Update the stored Projects API URL (aliases --api-url and --projects-url). Reuses the stored platform key and organization unless overridden.'
    )
    return 0
  }
  const urlFlag = ['--url', '--api-url', '--projects-url'].find((name) =>
    args.includes(name)
  )
  const requestedUrl = urlFlag ? flag(args, urlFlag) : undefined
  if (urlFlag && (!requestedUrl || requestedUrl.startsWith('--'))) {
    io.log(`FAIL ${urlFlag} requires a Projects API URL`)
    return 2
  }
  let apiUrl =
    requestedUrl ?? io.env.PROJECTS_API_URL ?? DEFAULT_PROJECTS_API_URL
  try {
    const parsed = new URL(apiUrl)
    if (
      !['https:', 'http:'].includes(parsed.protocol) ||
      parsed.username ||
      parsed.password ||
      parsed.search ||
      parsed.hash
    )
      throw new Error()
    apiUrl = parsed.href.replace(/\/+$/, '')
  } catch {
    io.log(
      'FAIL Projects API URL must be an HTTP(S) URL without credentials, a query or a fragment'
    )
    return 2
  }
  const stored = urlFlag ? await readCredentials(env.homeDir) : null
  let key = flag(args, '--key') ?? stored?.apiKey
  if (key === '-' || (!key && !io.stdinIsTTY))
    key = (await io.readStdin()).trim()
  if (!key) key = await io.ask('876 platform key (876_sk_...): ')
  let organizationId =
    flag(args, '--org') ??
    stored?.organizationId ??
    io.env.PROJECTS_ORGANIZATION_ID
  if (!organizationId && io.stdinIsTTY)
    organizationId = await io.ask('Organization id: ')
  if (!organizationId) {
    io.log('FAIL organization id required (--org <id>)')
    return 1
  }
  const check = await validatePlatformKey(
    { apiKey: key, apiUrl, organizationId },
    io.fetch
  )
  if (!check.ok) {
    io.log(`FAIL ${check.error}`)
    return 1
  }
  let projectKey =
    flag(args, '--project')?.trim() ??
    stored?.projectKey ??
    io.env.PROJECTS_PROJECT_KEY?.trim()
  if (projectKey === undefined && io.stdinIsTTY)
    projectKey = await io.ask('Default project key (optional): ')
  const path = await writeCredentials(env.homeDir, {
    apiKey: key,
    apiUrl,
    projectsApiUrl: apiUrl,
    organizationId,
    userId: flag(args, '--user') ?? stored?.userId ?? '',
    ...(projectKey ? { projectKey } : {}),
  })
  await chmod(path, 0o600)
  io.log(`ok   logged in; credentials written to ${path}`)
  return 0
}

async function setup(args: string[], env: HostEnvironment, io: IntegrationIo) {
  const yes = args.includes('--yes') || args.includes('-y')
  const root = args.includes('--local')
    ? findRepoRoot(flag(args, '--repo') ?? io.cwd)
    : null
  const local = root ? { repoRoot: root } : null
  if (args.includes('--local') && !root) {
    io.log(
      'FAIL --local needs to run inside the 876 checkout (or --repo <path>)'
    )
    return 1
  }
  const detected = await detectTargets(env)
  const wanted = flagAll(args, '--harness')
  for (const w of wanted)
    if (!SETUP_TARGETS.some((t) => t.id === w)) {
      io.log(
        `FAIL unknown harness ${w}; known: ${SETUP_TARGETS.map((t) => t.id).join(', ')}`
      )
      return 1
    }
  io.log('Detected harnesses:')
  for (const { target, evidence } of detected)
    io.log(`  ${target.id} (${target.name}) at ${evidence}`)
  if (args.includes('--dry-run')) return 0
  if (detected.length === 0 && wanted.length === 0) {
    io.log('  none')
    return 0
  }
  let chosen = wanted.length
    ? SETUP_TARGETS.filter((t) => wanted.includes(t.id))
    : detected.map((d) => d.target)
  if (!wanted.length && !yes) {
    const answer = await io.ask(
      `Set up which? [all] (comma separated: ${chosen.map((t) => t.id).join(', ')}): `
    )
    if (answer && answer !== 'all') {
      const ids = answer.split(/[\s,]+/).filter(Boolean)
      chosen = chosen.filter((t) => ids.includes(t.id))
    }
  }
  const cli = await resolveCli(env, local)
  const launch = mcpLaunch(local)
  for (const target of chosen) {
    const r = await setupTarget(target, env, { cli, launch })
    io.log(`ok   ${r.id}: mcp ${r.mcp}, hooks ${r.hooks}`)
  }
  return 0
}

export async function runIntegrationCommand(
  group: string,
  args: string[],
  env: HostEnvironment,
  io: IntegrationIo,
  options: ConnectOptions = {}
): Promise<number> {
  switch (group) {
    case 'login':
      return login(args, env, io)
    case 'connect':
      return commandConnect(args, env, io, options)
    case 'setup':
      return setup(args, env, io)
    case 'doctor': {
      const checks = await runDoctor(
        env,
        io.fetch,
        undefined,
        inspectAgentToolsBuilds(),
        { cwd: io.cwd }
      )
      for (const c of checks) io.log(renderCheck(c))
      return checks.every((c) => c.ok) ? 0 : 1
    }
    case 'hook': {
      // Never blocks the harness: always exit 0 within the hook budget,
      // stdout only for injection. A slow API loses this event, not the turn.
      try {
        const [harness, event] = args
        if (!HOOK_HARNESSES.includes(harness as HookHarness) || !event) return 0
        const work = (async () => {
          // Self-heal: a session start repairs MCP registrations that
          // cannot launch (a moved checkout, a workspace-relative command).
          if (/^session[._-]?(start|created)$/i.test(event))
            await syncAllHarnesses(env, { repairOnly: true }).catch(() => {})
          return runHook(harness as HookHarness, event, await io.readStdin(), {
            homeDir: env.homeDir,
            env: io.env,
            cwd: io.cwd,
          })
        })()
        const out = await Promise.race([
          work,
          new Promise<null>((done) =>
            setTimeout(done, HOOK_DEADLINE_MS, null).unref()
          ),
        ])
        if (out) io.log(out)
      } catch {
        // swallow
      }
      return 0
    }
    default:
      return 1
  }
}
