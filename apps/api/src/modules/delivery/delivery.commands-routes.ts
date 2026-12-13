import { Router } from 'express'
import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import * as controller from './delivery.commands-controller.js'

export function createDaemonCommandsRouter() {
  const router = Router({ mergeParams: true })
  const guard = [requireInternalKey, requireModules('delivery')]

  router.post('/delivery/daemon/commands', guard, controller.submitDaemonCommand)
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
    guard,
    controller.cancelExecution
  )
  router.post(
    '/delivery/executions/:executionId/relaunch',
    guard,
    controller.relaunchExecution
  )

  return router
}
