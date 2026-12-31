import {
  isTerminalDaemonCommandStatus,
  type Machine,
  type ProjectsClient,
} from '@876/projects'

import { describeApiError } from '../api-error.js'
import { commandNotAcceptedDetail } from './command-delivery.js'
import { detectRemoteDaemonHolds } from './delegate-admission.js'
import type { DelegateStartAnswer } from './delegate-start.js'
import type { DelegationApi } from './delegations.js'
import { projectsLaunchDeadline } from './offline-executions.js'

/** An idle daemon polls every 60 s, and a start takes some seconds more. */
export const REMOTE_START_WAIT_MS = 75_000
const POLL_DELAYS_MS = [250, 500, 1000, 2000] as const

type SubmitDelegateStart = Parameters<
  ProjectsClient['delivery']['daemonCommands']['submitDelegateStart']
>[1]

export type RemoteStart =
  | { state: 'answered'; answer: DelegateStartAnswer }
  /** The other daemon can still take the start, or has taken it and is at work. */
  | { state: 'waiting'; commandId: string; reason: string }

/**
 * Sends the start of a created execution to the daemon of another machine and
 * waits for its answer. It throws only when the start can no longer happen.
 */
export async function startOnMachine(input: {
  api: DelegationApi
  machine: { id: string; label: string; status: Machine | null }
  start: Omit<SubmitDelegateStart, 'machine'>
  waitMs: number
}): Promise<RemoteStart> {
  const { api, machine } = input
  const commands = api.projects.delivery.daemonCommands
  const submitted = await commands.submitDelegateStart(
    api.organizationId,
    { ...input.start, machine: machine.id },
    projectsLaunchDeadline()
  )
  if (submitted.error)
    throw new Error(
      `Could not send the launch to ${machine.label}: ${describeApiError(submitted.error)}`
    )
  let command = submitted.data
  const deadline = Date.now() + input.waitMs
  for (
    let attempt = 0;
    !isTerminalDaemonCommandStatus(command.status) && Date.now() < deadline;
    attempt++
  ) {
    const delay = POLL_DELAYS_MS[Math.min(attempt, POLL_DELAYS_MS.length - 1)]!
    await new Promise((resolve) =>
      setTimeout(resolve, Math.min(delay, deadline - Date.now()))
    )
    const polled = await commands
      .retrieve(api.organizationId, command.id, {
        signal: AbortSignal.timeout(3000),
      })
      .catch(() => null)
    if (polled?.data) command = polled.data
  }

  if (!isTerminalDaemonCommandStatus(command.status))
    return {
      state: 'waiting',
      commandId: command.id,
      reason:
        command.status === 'pending'
          ? (detectRemoteDaemonHolds(machine.status, {
              machineLabel: machine.label,
            })[0]?.line ??
            `waiting for the daemon on ${machine.label} to take the launch`)
          : `${machine.label} has taken the launch and is starting the worker`,
    }
  const answer = ('result' in command ? command.result?.delegation : null) as
    DelegateStartAnswer | null | undefined
  if (answer) return { state: 'answered', answer }
  const notAccepted = commandNotAcceptedDetail(machine.label, command)
  if (notAccepted) throw new Error(notAccepted)
  const error = 'result' in command ? command.result?.error : null
  throw new Error(
    `The launch on ${machine.label} ${command.status}: ${error ?? 'its daemon reported no reason'}`
  )
}
