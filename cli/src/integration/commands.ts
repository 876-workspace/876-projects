import { chmod } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'

import type { HostEnvironment } from '../env.js'
import {
  DEFAULT_API_URL,
  DEFAULT_PROJECTS_API_URL,
  validatePlatformKey,
  writeCredentials,
} from './credentials.js'
import { commandConnect, type ConnectOptions } from './connect.js'
import { renderCheck, runDoctor } from './doctor.js'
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

export const INTEGRATION_COMMANDS = ['login', 'setup', 'doctor', 'hook', 'connect']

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
    if (existsSync(join(dir, 'apps', 'projects-mcp', 'package.json')))
      return dir
    const parent = dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

async function login(args: string[], env: HostEnvironment, io: IntegrationIo) {
  let key = flag(args, '--key')
  if (key === '-' || (!key && !io.stdinIsTTY))
    key = (await io.readStdin()).trim()
  if (!key) key = await io.ask('876 platform key (876_sk_...): ')
  const apiUrl =
    flag(args, '--projects-url') ??
    io.env.PROJECTS_API_URL ??
    DEFAULT_PROJECTS_API_URL
  let organizationId = flag(args, '--org') ?? io.env.PROJECTS_ORGANIZATION_ID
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
    io.log(`FAIL key rejected: ${check.error}`)
    return 1
  }
  let projectKey =
    flag(args, '--project')?.trim() ?? io.env.PROJECTS_PROJECT_KEY?.trim()
  if (projectKey === undefined && io.stdinIsTTY)
    projectKey = await io.ask('Default project key (optional): ')
  const path = await writeCredentials(env.homeDir, {
    apiKey: key,
    apiUrl,
    projectsApiUrl:
      flag(args, '--projects-url') ??
      io.env.PROJECTS_API_URL ??
      DEFAULT_PROJECTS_API_URL,
    organizationId,
    userId: flag(args, '--user') ?? '',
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
      const checks = await runDoctor(env, io.fetch)
      for (const c of checks) io.log(renderCheck(c))
      return checks.every((c) => c.ok) ? 0 : 1
    }
    case 'hook': {
      // Never blocks the harness: always exit 0, stdout only for injection.
      try {
        const [harness, event] = args
        if (!HOOK_HARNESSES.includes(harness as HookHarness) || !event) return 0
        const out = await runHook(
          harness as HookHarness,
          event,
          await io.readStdin(),
          { homeDir: env.homeDir, env: io.env }
        )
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
