import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'

import type { AgentSession } from '@876/projects'

import type { HostEnvironment } from '../env.js'
import { resolveDelegationApi } from './delegations.js'
import { formatResumeCommand, type ResumeMetadata } from './resume.js'

export type ResumeOutput = { log: (message: string) => void }

/** `eight76 resume <executionId> [--print]` */
export async function commandResume(
  env: HostEnvironment,
  out: ResumeOutput,
  args: string[],
  read?: (executionId: string) => Promise<AgentSession | null>
): Promise<number> {
  const executionId = args.find((arg) => !arg.startsWith('--'))
  if (!executionId) {
    out.log('Usage: eight76 resume <executionId> [--print]')
    return 1
  }
  const session = read
    ? await read(executionId)
    : await (async () => {
        const api = await resolveDelegationApi(env.homeDir)
        if (!api) return null
        return (
          (
            await api.projects.agentSessions.retrieve(
              api.organizationId,
              executionId
            )
          ).data ?? null
        )
      })()
  if (!session) {
    out.log(
      `Session ${executionId} could not be read; run eight76 login first.`
    )
    return 1
  }
  const resume = session.runtime?.metadata?.resume as ResumeMetadata | undefined
  if (!resume) {
    out.log(
      `No resume command is recorded for ${executionId}: the daemon did not see this session end, or its harness has no verified resume form.`
    )
    return 1
  }
  if (!existsSync(resume.cwd)) {
    out.log(`The working directory ${resume.cwd} no longer exists.`)
    return 1
  }
  const parent = session.parentId
  if (args.includes('--print')) {
    out.log(formatResumeCommand(resume, parent))
    out.log(`Resumes ${resume.harness} session ${resume.nativeSessionId}.`)
    return 0
  }
  const [bin, ...rest] = resume.command
  const child = spawn(bin!, rest, {
    cwd: resume.cwd,
    stdio: 'inherit',
    env: {
      ...process.env,
      ...(parent ? { PROJECTS_PARENT_SESSION: parent } : {}),
    },
  })
  return await new Promise((resolve) => {
    child.on('error', () => {
      out.log(`Could not start ${bin}.`)
      resolve(1)
    })
    child.on('exit', (code) => resolve(code ?? 1))
  })
}
