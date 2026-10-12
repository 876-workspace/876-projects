import { CANONICAL_PROJECTS_MCP } from './canonical.js'
import { hostEnvironmentFromProcess, type HostEnvironment } from './env.js'
import { discoverHarnesses } from './harnesses/index.js'
import type { HarnessDetection, HarnessMcpState } from './harness.js'

export interface CliOutput {
  log(message: string): void
}

function mcpLabel(state: HarnessMcpState): string {
  switch (state) {
    case 'registered':
      return 'registered'
    case 'missing':
      return 'missing'
    case 'unreadable':
      return 'unreadable config'
    case 'not-installed':
      return '—'
  }
}

function pad(value: string, width: number): string {
  return value.length >= width
    ? value
    : value + ' '.repeat(width - value.length)
}

function renderTable(detections: HarnessDetection[]): string[] {
  const rows = detections.map((detection) => [
    detection.displayName,
    detection.installed ? 'yes' : 'no',
    mcpLabel(detection.projectsMcp),
    detection.installed ? (detection.configPaths[0] ?? '') : '',
  ])
  const widths = [0, 0, 0, 0]
  const header = ['Harness', 'Installed', 'Projects MCP', 'Config']
  for (const row of [header, ...rows]) {
    row.forEach((cell, index) => {
      widths[index] = Math.max(widths[index] ?? 0, cell.length)
    })
  }
  const lines = [
    header.map((cell, index) => pad(cell, widths[index] ?? 0)).join('  '),
    widths.map((width) => '-'.repeat(width)).join('  '),
    ...rows.map((row) =>
      row.map((cell, index) => pad(cell, widths[index] ?? 0)).join('  ')
    ),
  ]
  return lines
}

async function commandDiscover(
  env: HostEnvironment,
  out: CliOutput,
  json: boolean
): Promise<number> {
  const detections = await discoverHarnesses(env)
  if (json) {
    out.log(JSON.stringify(detections, null, 2))
    return 0
  }
  for (const line of renderTable(detections)) out.log(line)
  return 0
}

async function commandStatus(
  env: HostEnvironment,
  out: CliOutput,
  json: boolean
): Promise<number> {
  const detections = await discoverHarnesses(env)
  const installed = detections.filter((detection) => detection.installed)
  const missing = installed.filter(
    (detection) => detection.projectsMcp === 'missing'
  )
  const unreadable = installed.filter(
    (detection) => detection.projectsMcp === 'unreadable'
  )
  if (json) {
    out.log(
      JSON.stringify(
        {
          harnesses: detections.length,
          installed: installed.length,
          registered: installed.filter(
            (detection) => detection.projectsMcp === 'registered'
          ).length,
          missing: missing.map((detection) => detection.id),
          unreadable: unreadable.map((detection) => detection.id),
        },
        null,
        2
      )
    )
    return 0
  }
  for (const detection of detections) {
    if (!detection.installed) continue
    out.log(`${detection.displayName}: ${mcpLabel(detection.projectsMcp)}`)
  }
  if (installed.length === 0) out.log('No supported harnesses installed.')
  return 0
}

async function commandDoctor(
  env: HostEnvironment,
  out: CliOutput,
  json: boolean
): Promise<number> {
  const detections = await discoverHarnesses(env)
  const installed = detections.filter((detection) => detection.installed)
  const problems = installed.filter(
    (detection) =>
      detection.projectsMcp === 'missing' ||
      detection.projectsMcp === 'unreadable'
  )
  if (json) {
    out.log(
      JSON.stringify(
        {
          canonical: CANONICAL_PROJECTS_MCP,
          detections,
          problems: problems.map((detection) => detection.id),
          recommendation: problems.length > 0 ? '876 mcp sync' : null,
        },
        null,
        2
      )
    )
    return problems.length > 0 ? 1 : 0
  }
  out.log('876 Projects MCP Doctor')
  out.log('')
  out.log(
    `Canonical server: ${CANONICAL_PROJECTS_MCP.name} (${CANONICAL_PROJECTS_MCP.transport}: ${CANONICAL_PROJECTS_MCP.command} ${CANONICAL_PROJECTS_MCP.args.join(' ')})`
  )
  out.log('')
  for (const detection of detections) {
    if (!detection.installed) {
      out.log(`${detection.displayName}: not installed`)
      continue
    }
    const mark = detection.projectsMcp === 'registered' ? 'ok' : 'ACTION'
    out.log(
      `${detection.displayName}: ${mcpLabel(detection.projectsMcp)} [${mark}]`
    )
  }
  out.log('')
  if (problems.length > 0) {
    out.log('Recommended action:')
    out.log('876 mcp sync')
    return 1
  }
  out.log('All installed harnesses have Projects MCP registered.')
  return 0
}

function usage(out: CliOutput): number {
  out.log('Usage: 876 mcp <discover|status|doctor> [--json]')
  return 2
}

export async function runCli(
  argv: string[],
  env: HostEnvironment,
  out: CliOutput
): Promise<number> {
  const [group, command, ...rest] = argv
  if (group !== 'mcp') return usage(out)
  const json = rest.includes('--json')
  switch (command) {
    case 'discover':
      return commandDiscover(env, out, json)
    case 'status':
      return commandStatus(env, out, json)
    case 'doctor':
      return commandDoctor(env, out, json)
    default:
      return usage(out)
  }
}

const isMain = process.argv[1]?.endsWith('/cli.js') ?? false
if (isMain) {
  const out: CliOutput = { log: (message: string) => console.log(message) }
  void runCli(process.argv.slice(2), hostEnvironmentFromProcess(), out).then(
    (code) => {
      process.exitCode = code
    },
    (error) => {
      console.error('876 mcp failed:', error)
      process.exitCode = 1
    }
  )
}
