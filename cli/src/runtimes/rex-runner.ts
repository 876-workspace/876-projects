import { randomUUID } from 'node:crypto'
import { writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { RexClient } from './rex-client.js'
import { discardWorkerPrompt } from '../harnesses/worker-prompt-input.js'
import { ensureEnvFileDir, sweepEnvFiles } from './env-files.js'
import { supportedRex, unsupportedRexMessage } from './rex-config.js'

export type RexLaunch = {
  executionId: string
  label: string
  cwd: string
  command: string[]
  env: Record<string, string>
  after?: string[]
  machine?: string
  /** Home directory that owns `.876/run/env`, where the private env file is written. */
  homeDir: string
}

export type RexLaunchErrorKind =
  | 'rex-unavailable'
  | 'rex-incompatible'
  | 'environment-invalid'
  | 'dependency-failed'
  | 'rex-launch-rejected'

export const REX_UNAVAILABLE_HINT =
  'Install or start Rex, then run `rex server run`. Run `eight76 doctor` to check the setup.'

/** A Rex launch that did not start the worker, classified by what failed. */
export class RexLaunchError extends Error {
  constructor(
    readonly kind: RexLaunchErrorKind,
    message: string,
    options?: { cause?: unknown }
  ) {
    super(message, options)
    this.name = 'RexLaunchError'
  }

  /** The message with the fallback hint, which only applies when Rex is unavailable. */
  get hint() {
    return this.kind === 'rex-unavailable'
      ? `${this.message} ${REX_UNAVAILABLE_HINT}`
      : this.message
  }
}

function describe(error: unknown) {
  return error instanceof Error && error.message ? error.message : String(error)
}

/**
 * Sources the env file, then removes it whatever sourcing returned. The EXIT
 * trap covers shells that abort on a syntax error in a sourced file. A leading
 * `~/` means the home directory of the machine running the block.
 */
export const wrapper =
  'f=$1; shift; trap \'rm -f "$f"\' EXIT; case $f in "~/"*) f=$HOME/${f#"~/"};; esac; set -a; . "$f"; s=$?; rm -f "$f"; [ "$s" -eq 0 ] || exit 1; exec "$@"'

export async function runInRex(launch: RexLaunch, client: RexClient) {
  // A throw means no block started, so nothing will read and remove the prompt.
  return startBlock(launch, client).catch(async (error: unknown) => {
    await discardWorkerPrompt(launch.command)
    throw error
  })
}

async function startBlock(launch: RexLaunch, client: RexClient) {
  const rex = launch.machine ? client.onMachine(launch.machine) : client
  const contents = Object.entries(launch.env)
    .filter(([key]) => key !== 'REX_BLOCK')
    .map(([key, value]) => {
      if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key) || value.includes('\0'))
        throw new RexLaunchError(
          'environment-invalid',
          'Invalid Rex environment entry'
        )
      return `${key}='${value.replaceAll("'", "'\\''")}'\n`
    })
    .join('')

  const dir = await ensureEnvFileDir(launch.homeDir)
  await sweepEnvFiles(dir)

  try {
    const version = await rex.version()
    const server = await rex.server()
    const unsupported = !supportedRex(version)
      ? version
      : !supportedRex(server)
        ? server
        : null
    if (unsupported)
      throw new RexLaunchError(
        'rex-incompatible',
        unsupportedRexMessage(unsupported)
      )
    await rex.ensureSession('eight76')
  } catch (error) {
    if (error instanceof RexLaunchError) throw error
    throw new RexLaunchError(
      'rex-unavailable',
      `Rex is unavailable: ${describe(error)}`,
      { cause: error }
    )
  }
  for (const dependency of launch.after ?? []) {
    try {
      await rex.wait(dependency)
    } catch (error) {
      throw new RexLaunchError(
        'dependency-failed',
        `Waiting for ${dependency} failed: ${describe(error)}`,
        { cause: error }
      )
    }
  }

  const name = `eight76-${randomUUID()}.env`
  const file = join(dir, name)
  const remoteFile = `~/.876/run/env/${name}`
  const envFile = launch.machine ? remoteFile : file
  const label = launch.label || launch.executionId
  let created = false
  try {
    await writeFile(file, contents, { mode: 0o600, flag: 'wx' })
    if (launch.machine) {
      await rex.makeDir('~/.876/run/env')
      await rex.copyFile(file, remoteFile)
    }
    let blockRef: string
    try {
      blockRef = await rex.run([
        '-s',
        'eight76',
        '--shell=none',
        '--keep-open',
        '--focus=false',
        '--json',
        '--label',
        label,
        '--cwd',
        launch.cwd,
        '--',
        'sh',
        '-c',
        wrapper,
        '_',
        envFile,
        ...launch.command,
      ])
    } catch (error) {
      // A timeout or unreadable reply does not prove the block was not created.
      const found = await rex
        .list()
        .then((blocks) => blocks.find((block) => block.label === label))
        .catch(() => undefined)
      if (!found)
        throw new RexLaunchError(
          'rex-launch-rejected',
          `Rex did not start the worker: ${describe(error)}`,
          { cause: error }
        )
      blockRef = found.block_id
    }
    created = true
    // Creation is already confirmed. A very short task can exit and be
    // closed by the forwarder before this query completes.
    const process = await rex.process(blockRef).catch(() => null)
    return { blockRef, pid: process?.child?.pid ?? null }
  } catch (error) {
    if (!created) {
      if (launch.machine) await rex.removeFile(remoteFile).catch(() => {})
      else await rm(file, { force: true })
      if (!(error instanceof RexLaunchError))
        throw new RexLaunchError(
          'rex-launch-rejected',
          `Rex did not start the worker: ${describe(error)}`,
          { cause: error }
        )
    }
    throw error
  } finally {
    // Once the block exists, its wrapper owns the file. The child may still be
    // starting when Rex returns the creation response.
    if (launch.machine) await rm(file, { force: true })
  }
}
