import { randomUUID } from 'node:crypto'
import { rm, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { createRequire } from 'node:module'
import { ensureEnvFileDir, PROMPT_FILE_PREFIX } from '../runtimes/env-files.js'
import type { HarnessId } from '../harness.js'

function flagValue(args: readonly string[], flag: string): string | undefined {
  for (let i = 1; i < args.length; i++) {
    const arg = args[i]!
    if (arg === '--') break
    if (arg === flag) return args[i + 1]
    if (arg.startsWith(`${flag}=`)) return arg.slice(flag.length + 1)
  }
  return undefined
}

/**
 * The delegated command builder always appends the prompt last. Move it to a
 * private file before handing the command to any process launcher (including
 * Rex and systemd). The wrapper opens and unlinks the file before exec so
 * even a large prompt never becomes an argument or environment variable.
 */
export async function workerPromptInput(
  command: string[],
  harness: HarnessId,
  homeDir: string
): Promise<string[]> {
  if (!['claude', 'codex', 'agy', 'opencode'].includes(harness)) return command
  const prompt = command.at(-1)!
  const args = command.slice(0, -1)
  let stdinContent = prompt
  if (harness === 'codex') args.push('-')
  if (harness === 'agy') {
    // Antigravity 1.6.7 rejects `--print ''` with plain text on stdin
    // ("Error: empty prompt"). stream-json input reads one NDJSON user message
    // per line from stdin and requires `--output-format stream-json`.
    if (flagValue(args, '--output-format') !== 'stream-json') return command
    const inputFormat = flagValue(args, '--input-format')
    if (inputFormat !== undefined && inputFormat !== 'stream-json') {
      return command
    }
    const hasPrintFlag = args.at(-1) === '--print' || args.at(-1) === '-p'
    if (inputFormat === undefined) {
      const insertAt = hasPrintFlag ? args.length - 1 : args.length
      args.splice(insertAt, 0, '--input-format', 'stream-json')
    }
    if (hasPrintFlag) args.push('')
    stdinContent = `${JSON.stringify({
      event: 'user',
      message: { role: 'user', content: prompt },
    })}\n`
  }
  const file = join(
    await ensureEnvFileDir(homeDir),
    `${PROMPT_FILE_PREFIX}${randomUUID()}.txt`
  )
  await writeFile(file, stdinContent, { mode: 0o600, flag: 'wx' })
  if (process.platform === 'win32') {
    const crossSpawn = createRequire(import.meta.url).resolve('cross-spawn')
    return [
      process.execPath,
      '-e',
      `const [modulePath, file, bin, ...args] = process.argv.slice(1)
const fs = require('node:fs')
const fd = fs.openSync(file, 'r')
try {
  const result = require(modulePath).sync(bin, args, { stdio: [fd, 'inherit', 'inherit'] })
  if (result.error) throw result.error
  process.exitCode = result.status ?? 1
} finally {
  fs.closeSync(fd)
  fs.unlinkSync(file)
}`,
      crossSpawn,
      file,
      ...args,
    ]
  }
  return [
    '/bin/sh',
    '-c',
    'f=$1; shift; exec 3<"$f" || exit 1; rm -f -- "$f" || exit 1; exec "$@" <&3 3<&-',
    '_',
    file,
    ...args,
  ]
}

/**
 * Removes the prompt file of a command that did not start. A command that did
 * start removed its own, so this is safe to call for any ended launch.
 */
export async function discardWorkerPrompt(
  command: readonly string[] | undefined
): Promise<void> {
  const file = command?.find(
    (arg) =>
      basename(arg).startsWith(PROMPT_FILE_PREFIX) && arg.endsWith('.txt')
  )
  if (file) await rm(file, { force: true }).catch(() => undefined)
}
