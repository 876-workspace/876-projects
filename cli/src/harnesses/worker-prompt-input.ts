import { randomUUID } from 'node:crypto'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { sweepEnvFiles } from '../runtimes/env-files.js'
import type { HarnessId } from '../harness.js'

/**
 * Prompt files wait for their worker, which can stay queued far longer than a
 * credential file is kept, so they have their own directory and age limit.
 */
const PROMPT_MAX_AGE_MS = 7 * 24 * 60 * 60_000

const PROMPT_FILE =
  /[\\/]\.876[\\/]run[\\/]prompts[\\/]prompt-[0-9a-f-]{36}\.txt$/

const SHELL_WRAPPER =
  'f=$1; shift; exec 3<"$f" || exit 1; rm -f -- "$f" || exit 1; exec "$@" <&3 3<&-'

/**
 * Deletes the command's prompt file, if it has one. Call it when the command
 * will not run or has ended: a command that started removed the file itself.
 */
export async function removeWorkerPrompt(
  command: readonly string[] | null | undefined
): Promise<void> {
  for (const arg of command ?? [])
    if (PROMPT_FILE.test(arg))
      await rm(arg, { force: true }).catch(() => undefined)
}

/** The harness's own argv behind the prompt wrapper; other commands unchanged. */
export function unwrappedWorkerCommand(command: readonly string[]): string[] {
  const file = command.findIndex((arg) => PROMPT_FILE.test(arg))
  return command.slice(file + 1)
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
  if (harness === 'codex') args.push('-')
  // Agy refuses an empty print value and treats `-` as the prompt itself. With
  // no print flag it runs headless on whatever stdin holds.
  if (harness === 'agy') args.pop()
  const dir = join(homeDir, '.876', 'run', 'prompts')
  await mkdir(dir, { recursive: true, mode: 0o700 })
  await sweepEnvFiles(dir, Date.now(), PROMPT_MAX_AGE_MS)
  const file = join(dir, `prompt-${randomUUID()}.txt`)
  await writeFile(file, prompt, { mode: 0o600, flag: 'wx' })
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
  return ['/bin/sh', '-c', SHELL_WRAPPER, '_', file, ...args]
}
