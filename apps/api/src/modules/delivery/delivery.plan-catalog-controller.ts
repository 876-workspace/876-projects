import type { Request, Response } from 'express'
import { z } from 'zod'
import {
  createAccountSubscriptionInputSchema,
  importAiPlansInputSchema,
  listAccountSubscriptionsQuerySchema,
  listAiPlansQuerySchema,
  updateAccountSubscriptionInputSchema,
  updateAiPlanInputSchema,
  upsertAiPlanInputSchema,
} from '@876/projects/contracts'
import { sendProjectsResult } from '../../http/result.js'
import * as plans from './delivery.plan-catalog-service.js'
import * as subscriptions from './delivery.subscriptions-service.js'

const organizationParams = z.object({ organizationId: z.string().min(1) })
const planParams = organizationParams.extend({ planId: z.string().min(1) })
const subscriptionParams = organizationParams.extend({
  subscriptionId: z.string().min(1),
})

export async function upsertAiPlan(req: Request, res: Response) {
  const { organizationId } = organizationParams.parse(req.params)
  return sendProjectsResult(
    res,
    await plans.upsertAiPlan(
      organizationId,
      upsertAiPlanInputSchema.parse(req.body)
    )
  )
}

export async function importAiPlans(req: Request, res: Response) {
  const { organizationId } = organizationParams.parse(req.params)
  return sendProjectsResult(
    res,
    await plans.importAiPlans(
      organizationId,
      importAiPlansInputSchema.parse(req.body)
    )
  )
}

export async function listAiPlans(req: Request, res: Response) {
  const { organizationId } = organizationParams.parse(req.params)
  return sendProjectsResult(
    res,
    await plans.listAiPlans(
      organizationId,
      listAiPlansQuerySchema.parse(req.query)
    )
  )
}

export async function retrieveAiPlan(req: Request, res: Response) {
  const { organizationId, planId } = planParams.parse(req.params)
  return sendProjectsResult(
    res,
    await plans.retrieveAiPlan(organizationId, planId)
  )
}

export async function updateAiPlan(req: Request, res: Response) {
  const { organizationId, planId } = planParams.parse(req.params)
  return sendProjectsResult(
    res,
    await plans.updateAiPlan(
      organizationId,
      planId,
      updateAiPlanInputSchema.parse(req.body)
    )
  )
}

export async function retireAiPlan(req: Request, res: Response) {
  const { organizationId, planId } = planParams.parse(req.params)
  return sendProjectsResult(
    res,
    await plans.retireAiPlan(organizationId, planId)
  )
}

export async function createSubscription(req: Request, res: Response) {
  const { organizationId } = organizationParams.parse(req.params)
  return sendProjectsResult(
    res,
    await subscriptions.createSubscription(
      organizationId,
      createAccountSubscriptionInputSchema.parse(req.body)
    )
  )
}

export async function listSubscriptions(req: Request, res: Response) {
  const { organizationId } = organizationParams.parse(req.params)
  return sendProjectsResult(
    res,
    await subscriptions.listSubscriptions(
      organizationId,
      listAccountSubscriptionsQuerySchema.parse(req.query)
    )
  )
}

export async function retrieveSubscription(req: Request, res: Response) {
  const { organizationId, subscriptionId } = subscriptionParams.parse(
    req.params
  )
  return sendProjectsResult(
    res,
    await subscriptions.retrieveSubscription(organizationId, subscriptionId)
  )
}

export async function updateSubscription(req: Request, res: Response) {
  const { organizationId, subscriptionId } = subscriptionParams.parse(
    req.params
  )
  return sendProjectsResult(
    res,
    await subscriptions.updateSubscription(
      organizationId,
      subscriptionId,
      updateAccountSubscriptionInputSchema.parse(req.body)
    )
  )
}
