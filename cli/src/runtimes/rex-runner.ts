import { randomUUID } from 'node:crypto'
import { writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { RexClient } from './rex-client.js'
import { supportedRex } from './rex-config.js'

export type RexLaunch = {
  executionId: string
  label: string
  cwd: string
  command: string[]
  env: Record<string, string>
  after?: string[]
  machine?: string
}

const wrapper = 'set -a; . "$1" && rm -f "$1" || exit 1; shift; exec "$@"'

export async function runInRex(launch: RexLaunch, client: RexClient) {
  const rex = launch.machine ? client.onMachine(launch.machine) : client
  if (!supportedRex(await rex.version()) || !supportedRex(await rex.server()))
    throw new Error('Unsupported Rex version or API revision')
  await rex.ensureSession('eight76')
  for (const dependency of launch.after ?? []) await rex.wait(dependency)

  const name = `eight76-${randomUUID()}.env`
  const file = join(tmpdir(), name)
  const remoteFile = `/tmp/${name}`
  const envFile = launch.machine ? remoteFile : file
  let created = false
  try {
    const contents = Object.entries(launch.env)
      .filter(([key]) => key !== 'REX_BLOCK')
      .map(([key, value]) => {
        if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key) || value.includes('\0'))
          throw new Error('Invalid Rex environment entry')
        return `${key}='${value.replaceAll("'", "'\\''")}'\n`
      })
      .join('')
    await writeFile(file, contents, { mode: 0o600, flag: 'wx' })
    if (launch.machine) await rex.copyFile(file, remoteFile)
    const blockRef = await rex.run([
      '-s',
      'eight76',
      '--shell=none',
      '--keep-open',
      '--focus=false',
      '--json',
      '--label',
      launch.label || launch.executionId,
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
    created = true
    // Creation is already confirmed. A very short task can exit and be
    // closed by the forwarder before this query completes.
    const process = await rex.process(blockRef).catch(() => null)
    return { blockRef, pid: process?.child?.pid ?? null }
  } catch (error) {
    if (!created) {
      if (launch.machine) await rex.removeFile(remoteFile).catch(() => {})
      else await rm(file, { force: true })
    }
    throw error
  } finally {
    // Once the local block exists, its wrapper owns the file. The child may
    // still be starting when Rex returns the creation response.
    if (launch.machine) await rm(file, { force: true })
  }
}
