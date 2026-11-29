import express, {
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
  type Router,
} from 'express';
import type { CustomersRouterHelpers } from './kernel/host.js';
import {
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from './kernel/result.js';
import type {
  CreateApprovalInput,
  DecideApprovalInput,
  ListApprovalsQuery,
} from './approvals.schemas.js';
import type { ApprovalActor, ApprovalsService } from './approvals.service.js';

interface AuthLocals {
  session?: {
    userId?: string | null;
    organizationId?: string | null;
    role?: string | null;
  };
  projectsAuth?: {
    userId?: string | null;
    organizationId?: string | null;
    role?: string | null;
  };
  projectsDelegation?: unknown;
}

export interface ApprovalsController {
  list: RequestHandler;
  create: RequestHandler;
  get: RequestHandler;
  decide: RequestHandler;
}

function firstHeaderValue(
  value: string | string[] | undefined,
): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (Array.isArray(value) && value.length > 0) {
    const first = value[0]?.trim() ?? '';
    return first.length > 0 ? first : null;
  }
  return null;
}

function resolveOrganizationId(req: Request, res: Response): string | null {
  const paramOrg =
    typeof req.params.organizationId === 'string' &&
    req.params.organizationId.trim().length > 0
      ? req.params.organizationId.trim()
      : null;
  if (paramOrg) {
    return paramOrg;
  }

  const locals = res.locals as AuthLocals;
  const headerOrg = firstHeaderValue(req.headers['x-organization-id']);
  return (
    locals.session?.organizationId ??
    locals.projectsAuth?.organizationId ??
    headerOrg ??
    null
  );
}

export function extractApprovalActor(
  req: Request,
  res: Response,
): {
  actor: ApprovalActor;
  errorCode?: 'projects/customers-approval-not-allowed';
} {
  const locals = res.locals as AuthLocals;
  const headerActorType = firstHeaderValue(req.headers['x-issue-actor-type']);
  const headerActorId =
    firstHeaderValue(req.headers['x-actor-user-id']) ??
    firstHeaderValue(req.headers['x-876-actor-user-id']);

  const sessionUserId = locals.session?.userId?.trim() || null;
  const projectsAuthUserId = locals.projectsAuth?.userId?.trim() || null;
  const authenticatedUserId = sessionUserId ?? projectsAuthUserId;

  const role = locals.session?.role ?? locals.projectsAuth?.role ?? null;

  if (
    authenticatedUserId &&
    headerActorId &&
    authenticatedUserId !== headerActorId
  ) {
    return {
      actor: {
        userId: null,
        isAgent: false,
        role,
      },
      errorCode: 'projects/customers-approval-not-allowed',
    };
  }

  const isAgent =
    headerActorType === 'agent' ||
    locals.projectsDelegation !== undefined ||
    role === 'worker';

  return {
    actor: {
      userId: authenticatedUserId ?? headerActorId ?? null,
      isAgent,
      role,
    },
  };
}

function requireScope(
  helpers: CustomersRouterHelpers,
  access: 'read' | 'write',
): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const locals = res.locals as AuthLocals;

      if (locals.session?.userId && locals.session.organizationId) {
        if (access === 'write' && locals.session.role === 'operator-read') {
          sendProjectsError(res, 'projects/forbidden', {
            description: 'Read-only session cannot perform write operations',
          });
          return;
        }
        next();
        return;
      }

      if (locals.projectsAuth?.role === 'worker') {
        next();
        return;
      }

      const auth = await helpers.authorizeProjectsScope(
        req,
        'projects.platform.manage',
      );
      if (!auth.ok) {
        const isForbidden =
          auth.reason === 'forbidden' || auth.reason === 'insufficient_scope';
        sendProjectsError(
          res,
          isForbidden ? 'projects/forbidden' : 'projects/unauthorized',
          { description: auth.reason },
        );
        return;
      }

      if (access === 'write' && locals.projectsAuth?.role === 'operator-read') {
        sendProjectsError(res, 'projects/forbidden', {
          description: 'Read-only role cannot perform write operations',
        });
        return;
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}

export function createApprovalsController(
  service: ApprovalsService,
): ApprovalsController {
  return {
    async list(req, res, next) {
      try {
        const organizationId = resolveOrganizationId(req, res);
        if (!organizationId) {
          sendProjectsError(res, 'projects/unauthorized', {
            description: 'Organization context is required',
          });
          return;
        }

        const result = await service.listApprovals(
          organizationId,
          req.query as unknown as ListApprovalsQuery,
        );
        sendProjectsList(res, result, req.originalUrl);
      } catch (err) {
        next(err);
      }
    },

    async create(req, res, next) {
      try {
        const organizationId = resolveOrganizationId(req, res);
        if (!organizationId) {
          sendProjectsError(res, 'projects/unauthorized', {
            description: 'Organization context is required',
          });
          return;
        }

        const actorCheck = extractApprovalActor(req, res);
        if (actorCheck.errorCode) {
          sendProjectsError(res, actorCheck.errorCode, {
            description:
              'Actor identity header does not match authenticated user session',
          });
          return;
        }

        const result = await service.createApproval(
          organizationId,
          (req.body ?? {}) as CreateApprovalInput,
          actorCheck.actor,
        );
        sendProjectsResult(res, result, 201);
      } catch (err) {
        next(err);
      }
    },

    async get(req, res, next) {
      try {
        const organizationId = resolveOrganizationId(req, res);
        if (!organizationId) {
          sendProjectsError(res, 'projects/unauthorized', {
            description: 'Organization context is required',
          });
          return;
        }

        const approvalId = String(req.params.approvalId ?? '');
        const result = await service.getApproval(organizationId, approvalId);
        sendProjectsResult(res, result, 200);
      } catch (err) {
        next(err);
      }
    },

    async decide(req, res, next) {
      try {
        const organizationId = resolveOrganizationId(req, res);
        if (!organizationId) {
          sendProjectsError(res, 'projects/unauthorized', {
            description: 'Organization context is required',
          });
          return;
        }

        const actorCheck = extractApprovalActor(req, res);
        if (actorCheck.errorCode) {
          sendProjectsError(res, actorCheck.errorCode, {
            description:
              'Actor identity header does not match authenticated user session',
          });
          return;
        }

        const approvalId = String(req.params.approvalId ?? '');
        const result = await service.decideApproval(
          organizationId,
          approvalId,
          (req.body ?? {}) as DecideApprovalInput,
          actorCheck.actor,
        );
        sendProjectsResult(res, result, 200);
      } catch (err) {
        next(err);
      }
    },
  };
}

export function mountApprovalRoutes(
  router: Router,
  helpers: CustomersRouterHelpers,
  service: ApprovalsService,
): Router {
  const controller = createApprovalsController(service);
  const jsonParser = express.json();
  const parseJsonBody: RequestHandler = (req, res, next) => {
    if (req.body !== undefined) {
      next();
      return;
    }
    jsonParser(req, res, next);
  };

  router.get(
    '/approvals',
    requireScope(helpers, 'read'),
    helpers.requireModules('customers'),
    controller.list,
  );

  router.post(
    '/approvals',
    requireScope(helpers, 'write'),
    helpers.requireModules('customers'),
    parseJsonBody,
    controller.create,
  );

  router.get(
    '/approvals/:approvalId',
    requireScope(helpers, 'read'),
    helpers.requireModules('customers'),
    controller.get,
  );

  router.post(
    '/approvals/:approvalId/decide',
    requireScope(helpers, 'write'),
    helpers.requireModules('customers'),
    parseJsonBody,
    controller.decide,
  );

  return router;
}
