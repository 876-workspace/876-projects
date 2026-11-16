#!/usr/bin/env node
// Measure the MCP tool surface the 876 Projects server advertises.
//
// Spawns the built server (scripts/agent-tools/876-projects-mcp) or, with
// --source, the server from source (`pnpm --dir mcp dev`, no build), speaks
// stdio MCP, and prints what an agent harness pays at startup: tool count and
// the characters of every part of every tool definition, plus the server
// instructions.
//
// Usage: node scripts/agent-tools/measure-mcp-surface.mjs
//          [--profile <p>] [--json] [--top 25] [--source]
//
// Node built-ins only. Server stderr is ignored. Exits non-zero when the
// server does not answer within 30 s.

import { spawn } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const TIMEOUT_MS = 30_000
const scriptDir = dirname(fileURLToPath(import.meta.url))
const repoDir = join(scriptDir, '..', '..')

function parseArgs(argv) {
  const options = { profile: undefined, json: false, top: 25, source: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--json') options.json = true
    else if (arg === '--source') options.source = true
    else if (arg === '--profile') options.profile = argv[++i]
    else if (arg.startsWith('--profile='))
      options.profile = arg.slice('--profile='.length)
    else if (arg === '--top') options.top = Number(argv[++i])
    else if (arg.startsWith('--top='))
      options.top = Number(arg.slice('--top='.length))
    else throw new Error(`Unknown argument: ${arg}`)
  }
  if (options.profile === undefined && argv.some((a) => a === '--profile')) {
    throw new Error('--profile needs a value')
  }
  if (!Number.isInteger(options.top) || options.top < 0) {
    throw new Error('--top needs a non-negative integer')
  }
  return options
}

function launch(options) {
  const env = {
    ...process.env,
    INIT_CWD: process.env.INIT_CWD ?? process.cwd(),
  }
  if (options.profile) env.PROJECTS_MCP_PROFILE = options.profile
  const [command, args] = options.source
    ? ['pnpm', ['--dir', join(repoDir, 'mcp'), 'dev']]
    : [join(scriptDir, '876-projects-mcp'), []]
  // Own process group so the whole tree (pnpm, tsx, node) can be stopped.
  return spawn(command, args, {
    cwd: repoDir,
    env,
    stdio: ['pipe', 'pipe', 'ignore'],
    detached: true,
  })
}

function stop(child) {
  try {
    process.kill(-child.pid, 'SIGTERM')
  } catch {
    child.kill('SIGTERM')
  }
}

/** Minimal JSON-RPC client over newline-delimited stdio. */
function createClient(child) {
  const pending = new Map()
  let nextId = 1
  let buffer = ''

  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (chunk) => {
    buffer += chunk
    let newline = buffer.indexOf('\n')
    while (newline >= 0) {
      const line = buffer.slice(0, newline).trim()
      buffer = buffer.slice(newline + 1)
      newline = buffer.indexOf('\n')
      if (!line) continue
      let message
      try {
        message = JSON.parse(line)
      } catch {
        continue // not protocol output
      }
      const waiter = pending.get(message.id)
      if (!waiter) continue
      pending.delete(message.id)
      if (message.error)
        waiter.reject(new Error(message.error.message ?? 'MCP error'))
      else waiter.resolve(message.result)
    }
  })
  child.on('exit', (code, signal) => {
    for (const waiter of pending.values()) {
      waiter.reject(
        new Error(`server exited (${signal ?? code}) before answering`)
      )
    }
    pending.clear()
  })
  child.on('error', (error) => {
    for (const waiter of pending.values()) waiter.reject(error)
    pending.clear()
  })
  child.stdin.on('error', () => {})

  const write = (message) => child.stdin.write(`${JSON.stringify(message)}\n`)
  return {
    request(method, params) {
      const id = nextId++
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject })
        write({ jsonrpc: '2.0', id, method, params })
      })
    },
    notify(method, params) {
      write({ jsonrpc: '2.0', method, params })
    },
  }
}

const chars = (value) =>
  value === undefined ? 0 : JSON.stringify(value).length

function summarize(tools, instructions, options) {
  const totals = {
    name: 0,
    description: 0,
    inputSchema: 0,
    outputSchema: 0,
    annotations: 0,
  }
  const rows = tools.map((tool) => {
    const row = {
      name: tool.name,
      descriptionChars: (tool.description ?? '').length,
      inputSchemaChars: chars(tool.inputSchema),
      outputSchemaChars: chars(tool.outputSchema),
    }
    totals.name += tool.name.length
    totals.description += row.descriptionChars
    totals.inputSchema += row.inputSchemaChars
    totals.outputSchema += row.outputSchemaChars
    totals.annotations += chars(tool.annotations)
    return row
  })
  const weight = (row, tool) =>
    tool.name.length + row.descriptionChars + row.inputSchemaChars
  const top = rows
    .map((row, index) => ({ row, weight: weight(row, tools[index]) }))
    .sort((a, b) => b.weight - a.weight || a.row.name.localeCompare(b.row.name))
    .slice(0, options.top)
  return {
    profile: options.profile ?? null,
    source: options.source,
    toolCount: tools.length,
    nameChars: totals.name,
    descriptionChars: totals.description,
    inputSchemaChars: totals.inputSchema,
    outputSchemaChars: totals.outputSchema,
    annotationsChars: totals.annotations,
    definitionChars: totals.name + totals.description + totals.inputSchema,
    instructionsChars: (instructions ?? '').length,
    top: top.map(({ row, weight: w }) => ({ name: row.name, chars: w })),
    tools: rows,
  }
}

function printText(result) {
  const lines = [
    `profile            ${result.profile ?? '(server default)'}`,
    `tools              ${result.toolCount}`,
    `name chars         ${result.nameChars}`,
    `description chars  ${result.descriptionChars}`,
    `inputSchema chars  ${result.inputSchemaChars}`,
    `outputSchema chars ${result.outputSchemaChars}`,
    `annotations chars  ${result.annotationsChars}`,
    `name+desc+input    ${result.definitionChars}`,
    `instructions chars ${result.instructionsChars}`,
    '',
    `top ${result.top.length} tools by name + description + inputSchema chars`,
    ...result.top.map(
      (entry) => `  ${String(entry.chars).padStart(6)}  ${entry.name}`
    ),
  ]
  process.stdout.write(`${lines.join('\n')}\n`)
}

async function measure(options) {
  const child = launch(options)
  const timer = setTimeout(() => {
    process.stderr.write(
      `measure-mcp-surface: no answer from the server in ${TIMEOUT_MS / 1000} s\n`
    )
    stop(child)
    process.exit(1)
  }, TIMEOUT_MS)
  try {
    const client = createClient(child)
    const init = await client.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'measure-mcp-surface', version: '1.0.0' },
    })
    client.notify('notifications/initialized')
    const tools = []
    let cursor
    do {
      const page = await client.request('tools/list', cursor ? { cursor } : {})
      tools.push(...page.tools)
      cursor = page.nextCursor
    } while (cursor)
    return summarize(tools, init.instructions, options)
  } finally {
    clearTimeout(timer)
    stop(child)
  }
}

try {
  const options = parseArgs(process.argv.slice(2))
  const result = await measure(options)
  if (options.json) process.stdout.write(`${JSON.stringify(result)}\n`)
  else printText(result)
  process.exit(0)
} catch (error) {
  process.stderr.write(`measure-mcp-surface: ${error.message}\n`)
  process.exit(1)
}
