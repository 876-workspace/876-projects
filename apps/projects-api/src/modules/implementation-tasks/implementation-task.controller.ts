import type { Request, Response } from 'express'

import { sendProjectsList, sendProjectsResult } from '../../http/result.js'
import * as service from './implementation-task.service.js'
import {
  createTaskBodySchema,
  issueTasksParamsSchema,
  runTasksParamsSchema,
  syncTasksBodySchema,
  taskParamsSchema,
  updateTaskBodySchema,
} from './implementation-task.schemas.js'

export async function listTasks(req: Request, res: Response) {
  const params = runTasksParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listRunTasks(params.organizationId, params.runId),
    `/v1/organizations/${params.organizationId}/delivery/runs/${params.runId}/tasks`
  )
}

export async function listIssueTasks(req: Request, res: Response) {
  const params = issueTasksParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listIssueTasks(params.organizationId, params.issueRef),
    `/v1/organizations/${params.organizationId}/issues/${params.issueRef}/delivery/tasks`
  )
}

export async function createIssueTask(req: Request, res: Response) {
  const params = issueTasksParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createTask(
      params.organizationId,
      params.issueRef,
      createTaskBodySchema.parse(req.body)
    ),
    201
  )
}

export async function createTask(req: Request, res: Response) {
  const params = runTasksParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createRunTask(
      params.organizationId,
      params.runId,
      createTaskBodySchema.parse(req.body)
    ),
    201
  )
}

export async function syncTasks(req: Request, res: Response) {
  const params = runTasksParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.syncTasks(
      params.organizationId,
      params.runId,
      syncTasksBodySchema.parse(req.body)
    )
  )
}

export async function retrieveTask(req: Request, res: Response) {
  const params = taskParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieveTask(params.organizationId, params.taskId)
  )
}

export async function listAttempts(req: Request, res: Response) {
  const params = taskParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listAttempts(params.organizationId, params.taskId),
    `/v1/organizations/${params.organizationId}/delivery/tasks/${params.taskId}/attempts`
  )
}

export async function updateTask(req: Request, res: Response) {
  const params = taskParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.updateTask(
      params.organizationId,
      params.taskId,
      updateTaskBodySchema.parse(req.body)
    )
  )
}

export async function deleteTask(req: Request, res: Response) {
  const params = taskParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.deleteTask(params.organizationId, params.taskId)
  )
}
