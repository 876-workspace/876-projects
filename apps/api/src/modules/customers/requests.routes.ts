import express, {
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
  type Router,
} from 'express';
import type { CustomersRouterHelpers } from './kernel/host.js';
import { sendProjectsError, sendProjectsList, sendProjectsResult } from './kernel/result.js';
import { createRequireManageScope } from './route-auth.js';
import type {
  CreateClientRequestInput,
  DecideClientRequestDispositionInput,
  IntakeCrmRequestInput,
  ListClientRequestsQueryInput,
  UpdateClientRequestInput,
} from './requests.schemas.js';
import type { ClientRequestsService } from './requests.service.js';

interface ProjectsAuthLocals {
  organizationId?: unknown;
  userId?: unknown;
  role?: unknown;
}

const NON_HUMAN_ACTOR_TYPES = new Set(['agent', 'worker', 'ai', 'bot']);
const NON_HUMAN_AUTH_ROLES = new Set(['worker', 'agent', 'operator-read']);

function readHeader(req: Request, name: string): string | null {
  const value = req.header(name);
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readParam(req: Request, key: string): string | null {
  const raw = req.params[key];
  const single = Array.isArray(raw) ? raw[0] : raw;
  if (typeof single !== 'string') {
    return null;
  }
  const trimmed = single.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readLocalsEntry(res: Response, key: 'session' | 'projectsAuth'): ProjectsAuthLocals | null {
  if (!res.locals || typeof res.locals !== 'object') {
    return null;
  }
  const candidate = res.locals[key] as unknown;
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }
  return candidate as ProjectsAuthLocals;
}

function readNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function hasDelegationContext(res: Response): boolean {
  if (!res.locals || typeof res.locals !== 'object') {
    return false;
  }
  return res.locals.projectsDelegation !== undefined && res.locals.projectsDelegation !== null;
}

function resolveOrganizationId(req: Request, res: Response): string | null {
  const paramOrg = readParam(req, 'organizationId');
  if (paramOrg) {
    return paramOrg;
  }
  const session = readLocalsEntry(res, 'session');
  const sessionOrg = session ? readNonEmptyString(session.organizationId) : null;
  if (sessionOrg) {
    return sessionOrg;
  }
  const auth = readLocalsEntry(res, 'projectsAuth');
  const authOrg = auth ? readNonEmptyString(auth.organizationId) : null;
  if (authOrg) {
    return authOrg;
  }
  return (
    readHeader(req, 'x-organization-id') ??
    readHeader(req, 'x-876-organization-id')
  );
}

/**
 * Enforces D08 human-only disposition control at the HTTP boundary:
 * rejects AI/worker delegations, non-human roles, spoofed actor headers, and
 * agent actor headers, resolving a verified human `userId`.
 */
function resolveHumanDispositionActor(
  req: Request,
  res: Response,
):
  | { ok: true; userId: string }
  | {
      ok: false;
      code: 'projects/forbidden' | 'projects/unauthorized';
      message: string;
    } {
  if (hasDelegationContext(res)) {
    return {
      ok: false,
      code: 'projects/forbidden',
      message: 'Delegated workers and AI agents cannot decide client request dispositions.',
    };
  }

  const issueActorType = readHeader(req, 'x-issue-actor-type');
  const actorType = readHeader(req, 'x-actor-type');
  if (
    (issueActorType && NON_HUMAN_ACTOR_TYPES.has(issueActorType.toLowerCase())) ||
    (actorType && NON_HUMAN_ACTOR_TYPES.has(actorType.toLowerCase()))
  ) {
    return {
      ok: false,
      code: 'projects/forbidden',
      message: 'AI agents cannot decide client request dispositions.',
    };
  }

  const session = readLocalsEntry(res, 'session');
  const auth = readLocalsEntry(res, 'projectsAuth');
  const sessionRole = session ? readNonEmptyString(session.role) : null;
  const authRole = auth ? readNonEmptyString(auth.role) : null;
  const role = sessionRole ?? authRole;
  if (role && NON_HUMAN_AUTH_ROLES.has(role.toLowerCase())) {
    return {
      ok: false,
      code: 'projects/forbidden',
      message: 'Workers and read-only operators cannot decide client request dispositions.',
    };
  }

  const sessionUserId = session ? readNonEmptyString(session.userId) : null;
  const authUserId = auth ? readNonEmptyString(auth.userId) : null;
  const authenticatedUserId = sessionUserId ?? authUserId;
  const headerUserId =
    readHeader(req, 'x-user-id') ??
    readHeader(req, 'x-actor-user-id') ??
    readHeader(req, 'x-876-actor-user-id');

  if (authenticatedUserId && headerUserId && authenticatedUserId !== headerUserId) {
    return {
      ok: false,
      code: 'projects/forbidden',
      message: 'Actor header does not match authenticated human user.',
    };
  }

  const userId = authenticatedUserId ?? headerUserId;
  if (!userId) {
    return {
      ok: false,
      code: 'projects/unauthorized',
      message: 'Authenticated human user identity is required to decide a request disposition.',
    };
  }

  return { ok: true, userId };
}

function wrapAsync(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>,
): RequestHandler {
  return (req, res, next) => {
    void handler(req, res, next).catch(next);
  };
}

function requireOrganizationId(req: Request, res: Response): string | null {
  const organizationId = resolveOrganizationId(req, res);
  if (!organizationId) {
    sendProjectsError(res, 'projects/invalid-request', {
      param: 'organizationId',
      description: 'Missing organization context.',
    });
    return null;
  }
  return organizationId;
}

export function mountClientRequestRoutes(
  router: Router,
  helpers: CustomersRouterHelpers,
  service: ClientRequestsService,
): void {
  const gate = helpers.requireModules('customers');
  const requireReadScope = createRequireManageScope(helpers.authorizeProjectsScope, 'read');
  const requireWriteScope = createRequireManageScope(helpers.authorizeProjectsScope, 'write');
  const jsonBody = express.json();

  router.get(
    '/requests',
    requireReadScope,
    gate,
    wrapAsync(async (req, res) => {
      const organizationId = requireOrganizationId(req, res);
      if (!organizationId) {
        return;
      }

      const result = await service.listRequests(
        organizationId,
        (req.query ?? {}) as unknown as ListClientRequestsQueryInput,
      );
      sendProjectsList(res, result, req.originalUrl);
    }),
  );

  router.post(
    '/requests',
    requireWriteScope,
    gate,
    jsonBody,
    wrapAsync(async (req, res) => {
      const organizationId = requireOrganizationId(req, res);
      if (!organizationId) {
        return;
      }

      const result = await service.createDirectRequest(
        organizationId,
        (req.body ?? {}) as CreateClientRequestInput,
      );
      sendProjectsResult(res, result, 201);
    }),
  );

  router.post(
    '/requests/intake-crm',
    requireWriteScope,
    gate,
    jsonBody,
    wrapAsync(async (req, res) => {
      const organizationId = requireOrganizationId(req, res);
      if (!organizationId) {
        return;
      }

      const result = await service.intakeFromCrm(
        organizationId,
        (req.body ?? {}) as IntakeCrmRequestInput,
      );
      if (result.error !== null) {
        sendProjectsResult(res, result);
        return;
      }

      sendProjectsResult(
        res,
        { data: result.data.request, error: null },
        result.data.created ? 201 : 200,
      );
    }),
  );

  router.get(
    '/requests/:requestId',
    requireReadScope,
    gate,
    wrapAsync(async (req, res) => {
      const organizationId = requireOrganizationId(req, res);
      if (!organizationId) {
        return;
      }

      const requestId = readParam(req, 'requestId');
      if (!requestId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: 'requestId',
          description: 'Missing requestId parameter.',
        });
        return;
      }

      const result = await service.getRequest(organizationId, requestId);
      sendProjectsResult(res, result, 200);
    }),
  );

  router.patch(
    '/requests/:requestId',
    requireWriteScope,
    gate,
    jsonBody,
    wrapAsync(async (req, res) => {
      const organizationId = requireOrganizationId(req, res);
      if (!organizationId) {
        return;
      }

      const requestId = readParam(req, 'requestId');
      if (!requestId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: 'requestId',
          description: 'Missing requestId parameter.',
        });
        return;
      }

      const result = await service.updateRequest(
        organizationId,
        requestId,
        (req.body ?? {}) as UpdateClientRequestInput,
      );
      sendProjectsResult(res, result, 200);
    }),
  );

  router.post(
    '/requests/:requestId/disposition',
    requireWriteScope,
    gate,
    jsonBody,
    wrapAsync(async (req, res) => {
      const organizationId = requireOrganizationId(req, res);
      if (!organizationId) {
        return;
      }

      const requestId = readParam(req, 'requestId');
      if (!requestId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: 'requestId',
          description: 'Missing requestId parameter.',
        });
        return;
      }

      const actor = resolveHumanDispositionActor(req, res);
      if (!actor.ok) {
        sendProjectsError(res, actor.code, { description: actor.message });
        return;
      }

      const result = await service.decideDisposition(
        organizationId,
        requestId,
        actor.userId,
        (req.body ?? {}) as DecideClientRequestDispositionInput,
      );
      sendProjectsResult(res, result, 200);
    }),
  );

  router.get(
    '/engagements/:engagementId/requests',
    requireReadScope,
    gate,
    wrapAsync(async (req, res) => {
      const organizationId = requireOrganizationId(req, res);
      if (!organizationId) {
        return;
      }

      const engagementId = readParam(req, 'engagementId');
      if (!engagementId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: 'engagementId',
          description: 'Missing engagementId parameter.',
        });
        return;
      }

      const result = await service.listEngagementRequests(
        organizationId,
        engagementId,
        (req.query ?? {}) as unknown as ListClientRequestsQueryInput,
      );
      sendProjectsList(res, result, req.originalUrl);
    }),
  );
}
