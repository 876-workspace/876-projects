import { Router, type Request, type RequestHandler } from 'express'
import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { requireSessionWriter } from '../agent-sessions/agent-session.access.js'
import { requireProjectAccessVia } from '../software/project-access.js'
import { projectIdOfExecution } from './delivery.access.js'
import * as controller from './delivery.commands-controller.js'

const executionParam = (req: Request) => req.params.executionId
/** The Execution a start names; a job names none. */
const startedExecution = (req: Request) =>
  (req.body as { executionId?: unknown } | undefined)?.executionId

const onlyForStart =
  (guard: RequestHandler): RequestHandler =>
  (req, res, next) =>
    (req.body as { kind?: unknown } | undefined)?.kind === 'delegate_start'
      ? guard(req, res, next)
      : next()

export function createDaemonCommandsRouter() {
  const router = Router({ mergeParams: true })
  const guard = [requireInternalKey, requireModules('delivery')]
  const guardSession = (sessionOf: (req: Request) => unknown) => [
    requireProjectAccessVia(
      (req, organizationId) =>
        projectIdOfExecution(organizationId, sessionOf(req)),
      'write',
      { notFoundCode: 'projects/not-found' }
    ),
    requireSessionWriter(sessionOf),
  ]
  const [guardStartProject, guardStartWriter] = guardSession(startedExecution)

  router.post(
    '/delivery/daemon/commands',
    guard,
    onlyForStart(guardStartProject!),
    onlyForStart(guardStartWriter!),
    controller.submitDaemonCommand
  )
  router.get('/delivery/daemon/commands', guard, controller.listMachineCommands)
  router.get(
    '/delivery/daemon/commands/:commandId',
    guard,
    controller.retrieveDaemonCommand
  )
  router.post(
    '/delivery/daemon/commands/:commandId/ack',
    guard,
    controller.acknowledgeDaemonCommand
  )
  router.post(
    '/delivery/daemon/commands/:commandId/result',
    guard,
    controller.reportDaemonCommandResult
  )
  router.post(
    '/delivery/executions/:executionId/cancel',
    [...guard, ...guardSession(executionParam)],
    controller.cancelExecution
  )
  router.post(
    '/delivery/executions/:executionId/relaunch',
    [...guard, ...guardSession(executionParam)],
    controller.relaunchExecution
  )

  return router
}
