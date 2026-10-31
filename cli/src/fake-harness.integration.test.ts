import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { buildDelegatedLaunchRequest } from './delegation.js'
import { launchAgent } from './launch.js'
import type { LaunchProjectsClient } from './projects.js'
import { canonicalEntry } from './registration.js'

let directory: string | undefined
afterEach(async () => {
  vi.unstubAllEnvs()
  if (directory) await rm(directory, { recursive: true, force: true })
})

it('launches a real fake harness with only child credentials and reconciles its report', async () => {
  directory = await mkdtemp(join(tmpdir(), '876-fake-harness-'))
  const bin = join(directory, 'bin')
  const output = join(directory, 'child.json')
  await mkdir(bin)
  await mkdir(join(directory, '.codex'))
  await writeFile(
    join(directory, '.codex', 'config.toml'),
    `[mcp_servers.876-projects]\ncommand = ${JSON.stringify(canonicalEntry(false).command)}\nargs = ${JSON.stringify(canonicalEntry(false).args)}\n`
  )
  await writeFile(
    join(bin, 'codex'),
    '#!/usr/bin/env node\nrequire("node:fs").writeFileSync(process.env.FAKE_OUTPUT, JSON.stringify({ args: process.argv.slice(2), token: process.env.PROJECTS_DELEGATION_TOKEN, secret: process.env.API_876_SECRET_KEY, execution: process.env.PROJECTS_EXECUTION_ID, brief: process.env.PROJECTS_BRIEF_ID }))\n',
    { mode: 0o755 }
  )
  vi.stubEnv('API_876_SECRET_KEY', 'parent-secret')
  const update = vi
    .fn()
    .mockResolvedValue({ data: { id: 'child' }, error: null })
  const revoke = vi.fn().mockResolvedValue({ data: true, error: null })
  const projects = {
    updateExecution: update,
    exchangeClaim: vi
      .fn()
      .mockResolvedValue({
        data: {
          tokenId: 'token',
          token: 'child-token',
          executionId: 'child',
          runId: 'run',
          expiresAt: Math.floor(Date.now() / 1000) + 7200,
        },
        error: null,
      }),
    finalReport: vi
      .fn()
      .mockResolvedValue({ data: { result: 'completed' }, error: null }),
    revokeDelegationToken: revoke,
  } as unknown as LaunchProjectsClient
  const request = buildDelegatedLaunchRequest(
    { taskId: 'task', briefId: 'brief', harness: 'codex', access: 'standard' },
    { runId: 'run', parentExecutionId: 'parent', issueId: 'ISS-1' }
  )
  request.command[0] = join(bin, 'codex')
  request.extraEnv = { FAKE_OUTPUT: output }
  request.tracked!.prepared = { executionId: 'child', claim: 'claim' }
  const outcome = await launchAgent(
    {
      homeDir: directory,
      pathDirs: [bin],
      platform: 'linux',
      pathSeparator: ':',
    },
    request,
    { projects, probeVersion: async () => 'test' }
  )
  expect(outcome.ok).toBe(true)
  const child = JSON.parse(await readFile(output, 'utf8'))
  expect(child).toMatchObject({
    token: 'child-token',
    execution: 'child',
    brief: 'brief',
  })
  expect(child.secret).toBeUndefined()
  expect(child.args.join(' ')).toContain('follow its worker instructions')
  expect(update).toHaveBeenCalledWith(
    'child',
    expect.objectContaining({ status: 'completed' })
  )
  expect(revoke).toHaveBeenCalledWith('token')
})
