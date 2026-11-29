import type { NextFunction, Request, Response } from 'express'
import type { z } from 'zod'

import { sendProjectsError as sendAccessError } from '../../http/result.js'
import {
  isPlainService,
  resolveProjectActor,
  resolveProjectScope,
  sendAccessFailure,
} from '../software/project-access.js'
import {
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from './kernel/result.js'
import {
  createEngagementSchema,
  linkEngagementProjectSchema,
  linkProjectCustomerSchema,
  listCustomerLinksQuerySchema,
  listCustomersQuerySchema,
  listEngagementsQuerySchema,
  transitionEngagementSchema,
  updateEngagementSchema,
  updateProjectCustomerLinkSchema,
} from './customers.schemas.js'
import type { CustomersService } from './customers.service.js'

function parseInput<T extends z.ZodType>(
  res: Response,
  schema: T,
  payload: unknown
): z.infer<T> | null {
  const parsed = schema.safeParse(payload)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    sendProjectsError(res, 'projects/invalid-request', {
      ...(issue?.path.length ? { param: issue.path.join('.') } : {}),
      ...(issue?.message ? { description: issue.message } : {}),
      details: { issues: parsed.error.issues },
    })
    return null
  }
  return parsed.data
}

function paramValue(req: Request, name: string): string | null {
  const raw = req.params[name]
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  return trimmed.length > 0 ? trimmed : null
}

function wrapAsync(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    void handler(req, res, next).catch(next)
  }
}

export function createCustomersController(service: CustomersService) {
  return {
    bootstrap: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      if (!organizationId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: 'organizationId',
        })
        return
      }
      sendProjectsResult(res, await service.bootstrap(organizationId), 200)
    }),

    listCustomers: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      if (!organizationId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: 'organizationId',
        })
        return
      }
      const query = parseInput(res, listCustomersQuerySchema, req.query)
      if (!query) return
      sendProjectsList(
        res,
        await service.listCustomers(organizationId, query),
        req.originalUrl
      )
    }),

    getCustomer: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const customerId = paramValue(req, 'customerId')
      if (!organizationId || !customerId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId ? 'organizationId' : 'customerId',
        })
        return
      }
      sendProjectsResult(
        res,
        await service.getCustomer(organizationId, customerId),
        200
      )
    }),

    listCustomerLinks: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      if (!organizationId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: 'organizationId',
        })
        return
      }
      const query = parseInput(res, listCustomerLinksQuerySchema, req.query)
      if (!query) return
      sendProjectsList(
        res,
        await service.listCustomerLinks(organizationId, query),
        req.originalUrl
      )
    }),

    listProjectCustomers: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const projectId = paramValue(req, 'projectId')
      if (!organizationId || !projectId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId ? 'organizationId' : 'projectId',
        })
        return
      }
      sendProjectsList(
        res,
        await service.listProjectCustomers(organizationId, projectId),
        req.originalUrl
      )
    }),

    linkProjectCustomer: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const projectId = paramValue(req, 'projectId')
      if (!organizationId || !projectId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId ? 'organizationId' : 'projectId',
        })
        return
      }
      const body = parseInput(res, linkProjectCustomerSchema, req.body)
      if (!body) return
      sendProjectsResult(
        res,
        await service.linkProjectCustomer(organizationId, projectId, body),
        201
      )
    }),

    updateProjectCustomerLink: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const projectId = paramValue(req, 'projectId')
      const linkId = paramValue(req, 'linkId')
      if (!organizationId || !projectId || !linkId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId
            ? 'organizationId'
            : !projectId
              ? 'projectId'
              : 'linkId',
        })
        return
      }
      const body = parseInput(res, updateProjectCustomerLinkSchema, req.body)
      if (!body) return
      sendProjectsResult(
        res,
        await service.updateProjectCustomerLink(
          organizationId,
          projectId,
          linkId,
          body
        ),
        200
      )
    }),

    unlinkProjectCustomer: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const projectId = paramValue(req, 'projectId')
      const linkId = paramValue(req, 'linkId')
      if (!organizationId || !projectId || !linkId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId
            ? 'organizationId'
            : !projectId
              ? 'projectId'
              : 'linkId',
        })
        return
      }
      sendProjectsResult(
        res,
        await service.unlinkProjectCustomer(organizationId, projectId, linkId),
        200
      )
    }),

    listEngagements: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      if (!organizationId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: 'organizationId',
        })
        return
      }
      const query = parseInput(res, listEngagementsQuerySchema, req.query)
      if (!query) return
      sendProjectsList(
        res,
        await service.listEngagements(organizationId, query),
        req.originalUrl
      )
    }),

    createEngagement: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      if (!organizationId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: 'organizationId',
        })
        return
      }
      const body = parseInput(res, createEngagementSchema, req.body)
      if (!body) return
      if (body.projects?.length) {
        try {
          const actor = await resolveProjectActor(req, res)
          if (!isPlainService(actor)) {
            const projectIds = new Set(
              body.projects.map(({ projectId }) => projectId)
            )
            for (const projectId of projectIds) {
              const { error } = await resolveProjectScope(
                organizationId,
                projectId,
                actor,
                'write'
              )
              if (error) {
                sendAccessError(res, error.code)
                return
              }
            }
          }
        } catch (error) {
          if (!sendAccessFailure(res, error)) throw error
          return
        }
      }
      sendProjectsResult(
        res,
        await service.createEngagement(organizationId, body),
        201
      )
    }),

    getEngagement: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const engagementId = paramValue(req, 'engagementId')
      if (!organizationId || !engagementId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId ? 'organizationId' : 'engagementId',
        })
        return
      }
      sendProjectsResult(
        res,
        await service.getEngagement(organizationId, engagementId),
        200
      )
    }),

    updateEngagement: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const engagementId = paramValue(req, 'engagementId')
      if (!organizationId || !engagementId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId ? 'organizationId' : 'engagementId',
        })
        return
      }
      const body = parseInput(res, updateEngagementSchema, req.body)
      if (!body) return
      sendProjectsResult(
        res,
        await service.updateEngagement(organizationId, engagementId, body),
        200
      )
    }),

    transitionEngagement: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const engagementId = paramValue(req, 'engagementId')
      if (!organizationId || !engagementId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId ? 'organizationId' : 'engagementId',
        })
        return
      }
      const body = parseInput(res, transitionEngagementSchema, req.body)
      if (!body) return
      sendProjectsResult(
        res,
        await service.transitionEngagement(organizationId, engagementId, body),
        200
      )
    }),

    getEngagementCloseReadiness: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const engagementId = paramValue(req, 'engagementId')
      if (!organizationId || !engagementId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId ? 'organizationId' : 'engagementId',
        })
        return
      }
      sendProjectsResult(
        res,
        await service.getEngagementCloseReadiness(organizationId, engagementId),
        200
      )
    }),

    listEngagementProjects: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const engagementId = paramValue(req, 'engagementId')
      if (!organizationId || !engagementId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId ? 'organizationId' : 'engagementId',
        })
        return
      }
      sendProjectsList(
        res,
        await service.listEngagementProjects(organizationId, engagementId),
        req.originalUrl
      )
    }),

    linkEngagementProject: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const engagementId = paramValue(req, 'engagementId')
      if (!organizationId || !engagementId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId ? 'organizationId' : 'engagementId',
        })
        return
      }
      const body = parseInput(res, linkEngagementProjectSchema, req.body)
      if (!body) return
      sendProjectsResult(
        res,
        await service.linkEngagementProject(organizationId, engagementId, body),
        201
      )
    }),

    unlinkEngagementProject: wrapAsync(async (req, res) => {
      const organizationId = paramValue(req, 'organizationId')
      const engagementId = paramValue(req, 'engagementId')
      const projectId = paramValue(req, 'projectId')
      if (!organizationId || !engagementId || !projectId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: !organizationId
            ? 'organizationId'
            : !engagementId
              ? 'engagementId'
              : 'projectId',
        })
        return
      }
      sendProjectsResult(
        res,
        await service.unlinkEngagementProject(
          organizationId,
          engagementId,
          projectId
        ),
        200
      )
    }),
  }
}
