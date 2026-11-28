import http from 'node:http';
import express, { type Request, type RequestHandler, type Router } from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import type {
  Approval,
  ChangeOrder,
  ChangeOrderIssue,
  Engagement,
  HandoverChecklistItem,
  ScopeBaseline,
} from '../../../db/generated/prisma/client.js';
import {
  type ScopeBaselineSnapshot,
  hashChangeOrderSubject,
  hashHandoverSubject,
  hashScopeBaselineSnapshot,
  hashScopeBaselineSubject,
} from '../kernel/hash.js';
import type { CustomersRouterHelpers } from '../kernel/host.js';
import type {
  ApprovalListWhereFilter,
  ApprovalsRepositoryPrisma,
  ApprovalsTransactionPrisma,
} from '../approvals.repository.js';
import { mountApprovalRoutes } from '../approvals.routes.js';
import {
  type ApprovalsServiceDeps,
  createApprovalsService,
} from '../approvals.service.js';

interface FakeTenant {
  id: string;
  organizationId: string;
}

function matchesApprovalWhere(
  row: Approval,
  where: ApprovalListWhereFilter,
): boolean {
  if (where.tenantId !== undefined && row.tenantId !== where.tenantId) {
    return false;
  }
  if (
    where.subjectType !== undefined &&
    row.subjectType !== where.subjectType
  ) {
    return false;
  }
  if (where.subjectId !== undefined) {
    if (typeof where.subjectId === 'string') {
      if (row.subjectId !== where.subjectId) {
        return false;
      }
    } else if (!where.subjectId.in.includes(row.subjectId)) {
      return false;
    }
  }
  if (where.decision !== undefined && row.decision !== where.decision) {
    return false;
  }
  if (where.kind !== undefined && row.kind !== where.kind) {
    return false;
  }
  if (where.requestedAt !== undefined) {
    if (typeof where.requestedAt === 'bigint') {
      if (row.requestedAt !== where.requestedAt) {
        return false;
      }
    } else if (!(row.requestedAt < where.requestedAt.lt)) {
      return false;
    }
  }
  if (where.id !== undefined) {
    if (typeof where.id === 'string') {
      if (row.id !== where.id) {
        return false;
      }
    } else if (!(row.id < where.id.lt)) {
      return false;
    }
  }
  if (
    where.OR !== undefined &&
    !where.OR.some((clause) => matchesApprovalWhere(row, clause))
  ) {
    return false;
  }
  if (
    where.AND !== undefined &&
    !where.AND.every((clause) => matchesApprovalWhere(row, clause))
  ) {
    return false;
  }
  return true;
}

function sortApprovalsDesc(rows: Approval[]): Approval[] {
  return [...rows].sort((a, b) => {
    if (a.requestedAt !== b.requestedAt) {
      return a.requestedAt > b.requestedAt ? -1 : 1;
    }
    if (a.id !== b.id) {
      return a.id > b.id ? -1 : 1;
    }
    return 0;
  });
}

function createFakePrisma(): {
  prisma: NonNullable<ApprovalsServiceDeps['prisma']>;
  tenants: FakeTenant[];
  approvals: Approval[];
  engagements: Array<Pick<Engagement, 'id' | 'tenantId'>>;
  handoverChecklistItems: HandoverChecklistItem[];
  scopeBaselines: ScopeBaseline[];
  changeOrders: ChangeOrder[];
  changeOrderIssues: ChangeOrderIssue[];
} {
  const tenants: FakeTenant[] = [
    { id: 'ten_1', organizationId: 'org_1' },
    { id: 'ten_2', organizationId: 'org_2' },
  ];
  let approvals: Approval[] = [];
  let engagements: Array<Pick<Engagement, 'id' | 'tenantId'>> = [];
  let handoverChecklistItems: HandoverChecklistItem[] = [];
  let scopeBaselines: ScopeBaseline[] = [];
  let changeOrders: ChangeOrder[] = [];
  let changeOrderIssues: ChangeOrderIssue[] = [];

  const db = {
    tenant: {
      async findUnique(args: {
        where: { id?: string; organizationId?: string };
      }) {
        const match = tenants.find(
          (t) =>
            (args.where.organizationId !== undefined &&
              t.organizationId === args.where.organizationId) ||
            (args.where.id !== undefined && t.id === args.where.id),
        );
        return match ?? null;
      },
      async findFirst(args: {
        where: { id?: string; organizationId?: string };
      }) {
        const match = tenants.find(
          (t) =>
            (args.where.organizationId !== undefined &&
              t.organizationId === args.where.organizationId) ||
            (args.where.id !== undefined && t.id === args.where.id),
        );
        return match ?? null;
      },
    },
    approval: {
      async findFirst(args: { where: { id: string; tenantId: string } }) {
        return (
          approvals.find(
            (row) =>
              row.id === args.where.id && row.tenantId === args.where.tenantId,
          ) ?? null
        );
      },
      async findMany(args: {
        where: ApprovalListWhereFilter;
        orderBy?: Array<{ requestedAt?: 'asc' | 'desc'; id?: 'asc' | 'desc' }>;
        take?: number;
        skip?: number;
      }) {
        const filtered = sortApprovalsDesc(
          approvals.filter((row) => matchesApprovalWhere(row, args.where)),
        );
        const start = args.skip ?? 0;
        const end = args.take !== undefined ? start + args.take : undefined;
        return filtered.slice(start, end);
      },
      async count(args: { where: ApprovalListWhereFilter }) {
        return approvals.filter((row) => matchesApprovalWhere(row, args.where))
          .length;
      },
      async create(args: { data: Approval }) {
        const created: Approval = { ...args.data };
        approvals.push(created);
        return created;
      },
      async updateMany(args: {
        where: { id: string; tenantId: string; decision?: string };
        data: Partial<Approval>;
      }) {
        let count = 0;
        for (let i = 0; i < approvals.length; i += 1) {
          const row = approvals[i];
          if (
            row.id === args.where.id &&
            row.tenantId === args.where.tenantId &&
            (args.where.decision === undefined ||
              row.decision === args.where.decision)
          ) {
            approvals[i] = { ...row, ...args.data };
            count += 1;
          }
        }
        return { count };
      },
    },
    scopeBaseline: {
      async findFirst(args: { where: { id: string; tenantId: string } }) {
        return (
          scopeBaselines.find(
            (row) =>
              row.id === args.where.id && row.tenantId === args.where.tenantId,
          ) ?? null
        );
      },
      async findMany(args: {
        where: {
          tenantId: string;
          engagementId?: string;
          id?: { in: string[] };
        };
      }) {
        return scopeBaselines.filter(
          (row) =>
            row.tenantId === args.where.tenantId &&
            (args.where.engagementId === undefined ||
              row.engagementId === args.where.engagementId) &&
            (args.where.id === undefined || args.where.id.in.includes(row.id)),
        );
      },
      async updateMany(args: {
        where: { id: string; tenantId: string; approvalId?: null };
        data: { approvalId: string | null };
      }) {
        let count = 0;
        for (let i = 0; i < scopeBaselines.length; i += 1) {
          const row = scopeBaselines[i];
          if (
            row.id === args.where.id &&
            row.tenantId === args.where.tenantId &&
            (args.where.approvalId === undefined ||
              row.approvalId === args.where.approvalId)
          ) {
            scopeBaselines[i] = {
              ...row,
              approvalId: args.data.approvalId,
            };
            count += 1;
          }
        }
        return { count };
      },
    },
    changeOrder: {
      async findFirst(args: { where: { id: string; tenantId: string } }) {
        return (
          changeOrders.find(
            (row) =>
              row.id === args.where.id && row.tenantId === args.where.tenantId,
          ) ?? null
        );
      },
      async findMany(args: {
        where: {
          tenantId: string;
          engagementId?: string;
          id?: { in: string[] };
        };
      }) {
        return changeOrders.filter(
          (row) =>
            row.tenantId === args.where.tenantId &&
            (args.where.engagementId === undefined ||
              row.engagementId === args.where.engagementId) &&
            (args.where.id === undefined || args.where.id.in.includes(row.id)),
        );
      },
      async updateMany(args: {
        where: { id: string; tenantId: string; status?: { in: string[] } };
        data: { status: string; updatedAt: bigint };
      }) {
        let count = 0;
        for (let i = 0; i < changeOrders.length; i += 1) {
          const row = changeOrders[i];
          if (
            row.id === args.where.id &&
            row.tenantId === args.where.tenantId &&
            (args.where.status === undefined ||
              args.where.status.in.includes(row.status))
          ) {
            changeOrders[i] = {
              ...row,
              status: args.data.status,
              updatedAt: args.data.updatedAt,
            };
            count += 1;
          }
        }
        return { count };
      },
    },
    changeOrderIssue: {
      async findMany(args: {
        where: { tenantId: string; changeOrderId: string };
      }) {
        return changeOrderIssues.filter(
          (row) =>
            row.tenantId === args.where.tenantId &&
            row.changeOrderId === args.where.changeOrderId,
        );
      },
    },
    engagement: {
      async findFirst({ where }: { where: { id: string; tenantId: string } }) {
        const match = engagements.find(
          (row) => row.id === where.id && row.tenantId === where.tenantId,
        );
        return match ? { ...match } : null;
      },
    },
    handoverChecklistItem: {
      async findMany({
        where,
      }: {
        where: { tenantId: string; engagementId: string };
      }) {
        return handoverChecklistItems
          .filter(
            (row) =>
              row.tenantId === where.tenantId &&
              row.engagementId === where.engagementId,
          )
          .map((row) => ({ ...row }));
      },
    },
    async $transaction<T>(
      fn: (tx: ApprovalsTransactionPrisma) => Promise<T>,
    ): Promise<T> {
      const approvalsSnapshot = approvals.map((row) => ({ ...row }));
      const engagementsSnapshot = engagements.map((row) => ({ ...row }));
      const handoverSnapshot = handoverChecklistItems.map((row) => ({
        ...row,
      }));
      const baselinesSnapshot = scopeBaselines.map((row) => ({ ...row }));
      const changeOrdersSnapshot = changeOrders.map((row) => ({ ...row }));
      const issuesSnapshot = changeOrderIssues.map((row) => ({ ...row }));
      try {
        return await fn(db as unknown as ApprovalsTransactionPrisma);
      } catch (err) {
        approvals = approvalsSnapshot;
        engagements = engagementsSnapshot;
        handoverChecklistItems = handoverSnapshot;
        scopeBaselines = baselinesSnapshot;
        changeOrders = changeOrdersSnapshot;
        changeOrderIssues = issuesSnapshot;
        throw err;
      }
    },
  };

  return {
    prisma: db as unknown as NonNullable<ApprovalsServiceDeps['prisma']>,
    tenants,
    get approvals() {
      return approvals;
    },
    get engagements() {
      return engagements;
    },
    get handoverChecklistItems() {
      return handoverChecklistItems;
    },
    get scopeBaselines() {
      return scopeBaselines;
    },
    get changeOrders() {
      return changeOrders;
    },
    get changeOrderIssues() {
      return changeOrderIssues;
    },
  };
}

function makeBaseline(overrides: Partial<ScopeBaseline> = {}): ScopeBaseline {
  const snapshot = overrides.snapshot ?? {
    requirements: [
      { issueId: 'iss_1', title: 'Setup API', acceptance: ['200'] },
    ],
    deliverables: [{ id: 'del_1', name: 'API Spec' }],
    exclusions: [],
    assumptions: [],
    priceReference: { quoteId: null },
  };
  const contentHash =
    overrides.contentHash ??
    hashScopeBaselineSnapshot(snapshot as ScopeBaselineSnapshot);
  return {
    id: 'sb_1',
    tenantId: 'ten_1',
    engagementId: 'eng_1',
    sequence: 1,
    snapshot: snapshot as ScopeBaseline['snapshot'],
    contentHash,
    approvalId: null,
    createdAt: 1_700_000_000n,
    ...overrides,
  };
}

function makeChangeOrder(overrides: Partial<ChangeOrder> = {}): ChangeOrder {
  return {
    id: 'co_1',
    tenantId: 'ten_1',
    number: 1,
    engagementId: 'eng_1',
    fromBaselineId: 'sb_1',
    toBaselineId: null,
    title: 'Add SSO login',
    impact: { days: 5, scopeDelta: 'Added SAML SSO' },
    status: 'sent',
    quoteId: 'qt_1',
    createdAt: 1_700_000_100n,
    updatedAt: 1_700_000_100n,
    ...overrides,
  };
}

function createMockCloudHelpers(options?: {
  allowedModules?: string[];
  allowScope?: (req: Request, scope: string) => { ok: true } | { ok: false; reason: string };
}): CustomersRouterHelpers {
  const allowedModules = new Set(options?.allowedModules ?? ['customers']);

  return {
    requireInternalKey: ((_req, _res, next) => next()) as RequestHandler,
    async authorizeProjectsScope(req: Request, scope: string) {
      if (options?.allowScope) {
        return options.allowScope(req, scope);
      }
      const auth = req.headers.authorization;
      if (!auth || !auth.startsWith('Bearer ')) {
        return { ok: false, reason: 'missing_token' };
      }
      if (auth === 'Bearer forbidden') {
        return { ok: false, reason: 'forbidden' };
      }
      return { ok: true };
    },
    createRouter(): Router {
      return express.Router();
    },
    requireModules(...modules: string[]): RequestHandler {
      return (_req, res, next) => {
        for (const mod of modules) {
          if (!allowedModules.has(mod)) {
            res.status(403).json({
              error: {
                code: 'projects/forbidden',
                message: `Module '${mod}' is not enabled`,
              },
            });
            return;
          }
        }
        next();
      };
    },
  };
}

async function startTestServer(
  helpers: CustomersRouterHelpers,
  prisma: NonNullable<ApprovalsServiceDeps['prisma']>,
  nowValue = 1_700_000_500,
  mountPrefix = '/',
): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
}> {
  const app = express();

  app.use((req, res, next) => {
    const locals = res.locals as {
      session?: { userId?: string; organizationId?: string; role?: string };
      projectsAuth?: { userId?: string; organizationId?: string; role?: string };
      projectsDelegation?: unknown;
    };

    const testSessionUser = req.headers['x-test-session-user'];
    const testSessionOrg = req.headers['x-test-session-org'];
    const testSessionRole = req.headers['x-test-session-role'];
    if (typeof testSessionUser === 'string' && typeof testSessionOrg === 'string') {
      locals.session = {
        userId: testSessionUser,
        organizationId: testSessionOrg,
        role: typeof testSessionRole === 'string' ? testSessionRole : 'member',
      };
    }

    const testAuthRole = req.headers['x-test-projects-auth-role'];
    const testAuthOrg = req.headers['x-test-projects-auth-org'];
    const testAuthUser = req.headers['x-test-projects-auth-user'];
    if (typeof testAuthRole === 'string' || typeof testAuthOrg === 'string') {
      locals.projectsAuth = {
        role: typeof testAuthRole === 'string' ? testAuthRole : 'internal',
        organizationId:
          typeof testAuthOrg === 'string' ? testAuthOrg : 'org_1',
        userId: typeof testAuthUser === 'string' ? testAuthUser : null,
      } as unknown as { userId?: string; organizationId?: string; role?: string };
    }

    if (req.headers['x-test-delegation'] === '1') {
      locals.projectsDelegation = { taskId: 'del_1' };
    }

    next();
  });

  const service = createApprovalsService({
    prisma,
    now: () => nowValue,
  });
  const router = mountApprovalRoutes(
    express.Router({ mergeParams: true }),
    helpers,
    service,
  );
  app.use(mountPrefix, router);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Unexpected server address');
  }

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => {
          if (err) {
            reject(err);
            return;
          }
          resolve();
        });
      }),
  };
}

describe('approvals service', () => {
  it('constructs lazily without invoking getPrisma() eagerly when PROJECTS_DATABASE_URL is unset', () => {
    const previousUrl = process.env.PROJECTS_DATABASE_URL;
    delete process.env.PROJECTS_DATABASE_URL;
    try {
      const lazyService = createApprovalsService();
      expect(typeof lazyService.createApproval).toBe('function');
      expect(typeof lazyService.decideApproval).toBe('function');
    } finally {
      if (previousUrl !== undefined) {
        process.env.PROJECTS_DATABASE_URL = previousUrl;
      }
    }
  });

  it('computes authoritative subjectHash for scope_baseline and honors matching client hash', async () => {
    const store = createFakePrisma();
    const baseline = makeBaseline();
    store.scopeBaselines.push(baseline);

    const expectedHash = hashScopeBaselineSubject({
      engagementId: baseline.engagementId,
      sequence: baseline.sequence,
      contentHash: baseline.contentHash,
    });

    const service = createApprovalsService({
      prisma: store.prisma,
      now: () => 1_700_000_500,
    });

    const res = await service.createApproval(
      'org_1',
      {
        subjectType: 'scope_baseline',
        subjectId: baseline.id,
        kind: 'client',
        approverContactId: 'cnt_1',
        subjectHash: expectedHash,
      },
      { userId: 'usr_1' },
    );

    expect(res.error).toBeNull();
    expect(res.data).toMatchObject({
      object: 'projects.approval',
      tenantId: 'ten_1',
      subjectType: 'scope_baseline',
      subjectId: 'sb_1',
      subjectHash: expectedHash,
      engagementId: 'eng_1',
      kind: 'client',
      decision: 'pending',
      approverContactId: 'cnt_1',
      approverUserId: null,
      method: null,
      requestedByUserId: 'usr_1',
      requestedAt: 1_700_000_500,
      decidedAt: null,
    });
    expect(res.data?.id.startsWith('apr_')).toBe(true);
  });

  it('rejects mismatched client-supplied subjectHash at creation time with 409', async () => {
    const store = createFakePrisma();
    store.scopeBaselines.push(makeBaseline());

    const service = createApprovalsService({
      prisma: store.prisma,
      now: () => 1_700_000_500,
    });

    const res = await service.createApproval(
      'org_1',
      {
        subjectType: 'scope_baseline',
        subjectId: 'sb_1',
        kind: 'internal',
        subjectHash: 'stale_client_hash',
      },
      { userId: 'usr_1' },
    );

    expect(res.data).toBeNull();
    expect(res.error?.httpStatus).toBe(409);
    expect(res.error?.code).toBe('projects/customers-approval-hash-mismatch');
    expect(store.approvals).toHaveLength(0);
  });

  it('approves scope_baseline and sets ScopeBaseline.approvalId atomically when live subjectHash matches', async () => {
    const store = createFakePrisma();
    const baseline = makeBaseline();
    store.scopeBaselines.push(baseline);

    let tick = 1_700_000_500;
    const service = createApprovalsService({
      prisma: store.prisma,
      now: () => tick,
    });

    const created = await service.createApproval(
      'org_1',
      {
        subjectType: 'scope_baseline',
        subjectId: baseline.id,
        kind: 'client',
        approverContactId: 'cnt_1',
      },
      { userId: 'usr_req' },
    );
    expect(created.error).toBeNull();
    const approvalId = created.data!.id;

    tick = 1_700_000_900;
    const decided = await service.decideApproval(
      'org_1',
      approvalId,
      {
        decision: 'approved',
        method: 'upload',
        evidenceFileId: 'fil_signed_pdf',
      },
      { userId: 'usr_internal' },
    );

    expect(decided.error).toBeNull();
    expect(decided.data).toMatchObject({
      id: approvalId,
      decision: 'approved',
      method: 'upload',
      evidenceFileId: 'fil_signed_pdf',
      approverUserId: 'usr_internal',
      approverContactId: 'cnt_1',
      decidedAt: 1_700_000_900,
    });
    expect(store.scopeBaselines[0].approvalId).toBe(approvalId);
  });

  it('allows conditional approval on scope_baseline with exceptions and sets approvalId', async () => {
    const store = createFakePrisma();
    store.scopeBaselines.push(makeBaseline());

    const service = createApprovalsService({
      prisma: store.prisma,
      now: () => 1_700_000_500,
    });

    const created = await service.createApproval(
      'org_1',
      {
        subjectType: 'scope_baseline',
        subjectId: 'sb_1',
        kind: 'client',
      },
      { userId: 'usr_1' },
    );

    const decided = await service.decideApproval(
      'org_1',
      created.data!.id,
      {
        decision: 'conditional',
        method: 'email',
        exceptions: 'Proceed subject to accessibility audit milestone',
      },
      { userId: 'usr_2' },
    );

    expect(decided.error).toBeNull();
    expect(decided.data?.decision).toBe('conditional');
    expect(decided.data?.exceptions).toBe(
      'Proceed subject to accessibility audit milestone',
    );
    expect(store.scopeBaselines[0].approvalId).toBe(created.data!.id);
  });

  it('approves and rejects change_order subjects cleanly and verifies live ChangeOrderIssue hash', async () => {
    const store = createFakePrisma();
    const co1 = makeChangeOrder({ id: 'co_1', status: 'sent' });
    const co2 = makeChangeOrder({ id: 'co_2', number: 2, status: 'internal_review' });
    store.changeOrders.push(co1, co2);
    store.changeOrderIssues.push(
      {
        tenantId: 'ten_1',
        changeOrderId: 'co_1',
        issueId: 'iss_b',
        createdAt: 1_700_000_110n,
      },
      {
        tenantId: 'ten_1',
        changeOrderId: 'co_1',
        issueId: 'iss_a',
        createdAt: 1_700_000_111n,
      },
    );

    let tick = 1_700_000_500;
    const service = createApprovalsService({
      prisma: store.prisma,
      now: () => tick,
    });

    const a1 = await service.createApproval(
      'org_1',
      { subjectType: 'change_order', subjectId: 'co_1', kind: 'client' },
      { userId: 'usr_1' },
    );
    expect(a1.data?.subjectHash).toBe(
      hashChangeOrderSubject({
        engagementId: co1.engagementId,
        fromBaselineId: co1.fromBaselineId,
        title: co1.title,
        impact: co1.impact,
        quoteId: co1.quoteId,
        issueIds: ['iss_a', 'iss_b'],
      }),
    );

    tick = 1_700_000_800;
    const approveRes = await service.decideApproval(
      'org_1',
      a1.data!.id,
      { decision: 'approved', method: 'in_person' },
      { userId: 'usr_2' },
    );
    expect(approveRes.error).toBeNull();
    expect(store.changeOrders[0].status).toBe('approved');
    expect(store.changeOrders[0].updatedAt).toBe(1_700_000_800n);

    const a2 = await service.createApproval(
      'org_1',
      { subjectType: 'change_order', subjectId: 'co_2', kind: 'internal' },
      { userId: 'usr_1' },
    );
    const rejectRes = await service.decideApproval(
      'org_1',
      a2.data!.id,
      { decision: 'rejected', method: 'email' },
      { userId: 'usr_2' },
    );
    expect(rejectRes.error).toBeNull();
    expect(store.changeOrders[1].status).toBe('declined');

    // Conditional approval also transitions a pre-approval ChangeOrder to approved
    const co3 = makeChangeOrder({
      id: 'co_3',
      number: 3,
      title: 'Conditional CO',
      status: 'sent',
    });
    store.changeOrders.push(co3);
    const a3 = await service.createApproval(
      'org_1',
      { subjectType: 'change_order', subjectId: 'co_3', kind: 'client' },
      { userId: 'usr_1' },
    );
    const conditionalRes = await service.decideApproval(
      'org_1',
      a3.data!.id,
      {
        decision: 'conditional',
        method: 'email',
        exceptions: 'Proceed excluding SSO logout webhook.',
      },
      { userId: 'usr_2' },
    );
    expect(conditionalRes.error).toBeNull();
    expect(conditionalRes.data?.decision).toBe('conditional');
    expect(conditionalRes.data?.exceptions).toBe(
      'Proceed excluding SSO logout webhook.',
    );
    expect(store.changeOrders[2].status).toBe('approved');
  });

  it('rejects stale subjectHash with 409 and leaves Approval pending when ScopeBaseline changes after request', async () => {
    const store = createFakePrisma();
    store.scopeBaselines.push(makeBaseline());

    const service = createApprovalsService({
      prisma: store.prisma,
      now: () => 1_700_000_500,
    });

    const created = await service.createApproval(
      'org_1',
      { subjectType: 'scope_baseline', subjectId: 'sb_1', kind: 'internal' },
      { userId: 'usr_1' },
    );

    // Mutate baseline after pending approval creation
    store.scopeBaselines[0].contentHash = 'mutated_content_hash';

    const decided = await service.decideApproval(
      'org_1',
      created.data!.id,
      { decision: 'approved', method: 'upload' },
      { userId: 'usr_2' },
    );

    expect(decided.data).toBeNull();
    expect(decided.error?.httpStatus).toBe(409);
    expect(decided.error?.code).toBe('projects/customers-approval-hash-mismatch');
    expect(store.approvals[0].decision).toBe('pending');
    expect(store.scopeBaselines[0].approvalId).toBeNull();
  });

  it('rejects stale subjectHash with 409 when ChangeOrder or ChangeOrderIssue changes after request', async () => {
    const store = createFakePrisma();
    store.changeOrders.push(makeChangeOrder());

    const service = createApprovalsService({
      prisma: store.prisma,
      now: () => 1_700_000_500,
    });

    const created = await service.createApproval(
      'org_1',
      { subjectType: 'change_order', subjectId: 'co_1', kind: 'client' },
      { userId: 'usr_1' },
    );

    // Add a ChangeOrderIssue after approval creation
    store.changeOrderIssues.push({
      tenantId: 'ten_1',
      changeOrderId: 'co_1',
      issueId: 'iss_added_later',
      createdAt: 1_700_000_600n,
    });

    const decidedAfterIssueAdd = await service.decideApproval(
      'org_1',
      created.data!.id,
      { decision: 'approved', method: 'upload' },
      { userId: 'usr_2' },
    );

    expect(decidedAfterIssueAdd.error?.httpStatus).toBe(409);
    expect(decidedAfterIssueAdd.error?.code).toBe(
      'projects/customers-approval-hash-mismatch',
    );
    expect(store.approvals[0].decision).toBe('pending');
    expect(store.changeOrders[0].status).toBe('sent');

    // Remove issue back, mutate title instead
    store.changeOrderIssues.length = 0;
    store.changeOrders[0].title = 'Changed Title Without New Approval';

    const decidedAfterTitleEdit = await service.decideApproval(
      'org_1',
      created.data!.id,
      { decision: 'approved', method: 'upload' },
      { userId: 'usr_2' },
    );

    expect(decidedAfterTitleEdit.error?.httpStatus).toBe(409);
    expect(decidedAfterTitleEdit.error?.code).toBe(
      'projects/customers-approval-hash-mismatch',
    );
    expect(store.approvals[0].decision).toBe('pending');
  });

  it('rejects double decisions (409), already-approved baseline (409), and invalid change order transitions (422)', async () => {
    const store = createFakePrisma();
    store.scopeBaselines.push(makeBaseline());
    store.changeOrders.push(makeChangeOrder({ status: 'sent' }));

    const service = createApprovalsService({
      prisma: store.prisma,
      now: () => 1_700_000_500,
    });

    const bApproval1 = await service.createApproval(
      'org_1',
      { subjectType: 'scope_baseline', subjectId: 'sb_1', kind: 'internal' },
      { userId: 'usr_1' },
    );
    const bApproval2 = await service.createApproval(
      'org_1',
      { subjectType: 'scope_baseline', subjectId: 'sb_1', kind: 'client' },
      { userId: 'usr_1' },
    );

    const firstDecision = await service.decideApproval(
      'org_1',
      bApproval1.data!.id,
      { decision: 'approved', method: 'in_person' },
      { userId: 'usr_2' },
    );
    expect(firstDecision.error).toBeNull();

    // Double decision on same approval
    const secondDecision = await service.decideApproval(
      'org_1',
      bApproval1.data!.id,
      { decision: 'rejected', method: 'email' },
      { userId: 'usr_2' },
    );
    expect(secondDecision.error?.httpStatus).toBe(409);
    expect(secondDecision.error?.code).toBe(
      'projects/customers-approval-already-decided',
    );

    // Second approval for an already-approved baseline
    const secondBaselineApproval = await service.decideApproval(
      'org_1',
      bApproval2.data!.id,
      { decision: 'approved', method: 'upload' },
      { userId: 'usr_2' },
    );
    expect(secondBaselineApproval.error?.httpStatus).toBe(409);
    expect(secondBaselineApproval.error?.code).toBe(
      'projects/customers-baseline-immutable',
    );

    // ChangeOrder already transitioned to post-approved state before decision
    const coApproval = await service.createApproval(
      'org_1',
      { subjectType: 'change_order', subjectId: 'co_1', kind: 'client' },
      { userId: 'usr_1' },
    );
    store.changeOrders[0].status = 'implemented';

    const invalidTransition = await service.decideApproval(
      'org_1',
      coApproval.data!.id,
      { decision: 'approved', method: 'upload' },
      { userId: 'usr_2' },
    );
    expect(invalidTransition.error?.httpStatus).toBe(422);
    expect(invalidTransition.error?.code).toBe(
      'projects/customers-change-order-invalid-transition',
    );
  });

  it('enforces D08 pre-Phase 05 guards: rejects method=portal, AI agents, missing actorUserId, and actor mismatches with 403', async () => {
    const store = createFakePrisma();
    store.scopeBaselines.push(makeBaseline());

    const service = createApprovalsService({
      prisma: store.prisma,
      now: () => 1_700_000_500,
    });

    const created = await service.createApproval(
      'org_1',
      { subjectType: 'scope_baseline', subjectId: 'sb_1', kind: 'client' },
      { userId: 'usr_1' },
    );

    const portalAttempt = await service.decideApproval(
      'org_1',
      created.data!.id,
      { decision: 'approved', method: 'portal' },
      { userId: 'usr_2' },
    );
    expect(portalAttempt.error?.httpStatus).toBe(403);
    expect(portalAttempt.error?.code).toBe(
      'projects/customers-approval-not-allowed',
    );

    const agentAttempt = await service.decideApproval(
      'org_1',
      created.data!.id,
      { decision: 'approved', method: 'upload' },
      { userId: 'usr_2', isAgent: true },
    );
    expect(agentAttempt.error?.httpStatus).toBe(403);
    expect(agentAttempt.error?.code).toBe(
      'projects/customers-approval-not-allowed',
    );

    const workerAttempt = await service.decideApproval(
      'org_1',
      created.data!.id,
      { decision: 'approved', method: 'upload' },
      { userId: 'usr_2', role: 'worker' },
    );
    expect(workerAttempt.error?.httpStatus).toBe(403);
    expect(workerAttempt.error?.code).toBe(
      'projects/customers-approval-not-allowed',
    );

    const missingActorAttempt = await service.decideApproval(
      'org_1',
      created.data!.id,
      { decision: 'approved', method: 'upload' },
      {},
    );
    expect(missingActorAttempt.error?.httpStatus).toBe(403);
    expect(missingActorAttempt.error?.code).toBe(
      'projects/customers-approval-not-allowed',
    );

    const mismatchAttempt = await service.decideApproval(
      'org_1',
      created.data!.id,
      {
        decision: 'approved',
        method: 'upload',
        approverUserId: 'usr_other',
      },
      { userId: 'usr_2' },
    );
    expect(mismatchAttempt.error?.httpStatus).toBe(403);
    expect(mismatchAttempt.error?.code).toBe(
      'projects/customers-approval-not-allowed',
    );

    // Approval must still be pending after all blocked attempts
    expect(store.approvals[0].decision).toBe('pending');
  });

  it('returns 404 for handover subjects when engagement does not exist or is cross-tenant', async () => {
    const store = createFakePrisma();
    store.engagements.push({ id: 'eng_other', tenantId: 'ten_2' });
    const service = createApprovalsService({
      prisma: store.prisma,
      now: () => 1_700_000_500,
    });

    for (const subjectId of ['eng_missing', 'eng_other']) {
      const res = await service.createApproval(
        'org_1',
        { subjectType: 'handover', subjectId, kind: 'client' },
        { userId: 'usr_1' },
      );
      expect(res.data).toBeNull();
      expect(res.error?.httpStatus).toBe(404);
      expect(res.error?.code).toBe(
        'projects/customers-approval-subject-not-found',
      );
    }
  });

  it('supports handover approval hashing, creation, conditional/approved decisions, and engagementId filtering', async () => {
    const store = createFakePrisma();
    store.engagements.push(
      { id: 'eng_1', tenantId: 'ten_1' },
      { id: 'eng_2', tenantId: 'ten_1' },
    );

    const itemA: HandoverChecklistItem = {
      id: 'hcl_1',
      tenantId: 'ten_1',
      engagementId: 'eng_1',
      category: 'repo_transfer',
      title: 'Repository ownership transferred',
      status: 'completed',
      required: true,
      vaultPointer: null,
      documentationUrl: 'https://docs.example.com/repo',
      projectsDocId: null,
      storageFileId: null,
      notes: 'Transferred GitHub org ownership',
      completedByUserId: 'usr_1',
      completedAt: 1_700_000_100n,
      revision: 0,
      createdAt: 1_700_000_050n,
      updatedAt: 1_700_000_100n,
    };
    const itemB: HandoverChecklistItem = {
      id: 'hcl_2',
      tenantId: 'ten_1',
      engagementId: 'eng_1',
      category: 'backups',
      title: 'Backup configuration verified',
      status: 'pending',
      required: true,
      vaultPointer: null,
      documentationUrl: null,
      projectsDocId: 'doc_1',
      storageFileId: null,
      notes: null,
      completedByUserId: null,
      completedAt: null,
      revision: 0,
      createdAt: 1_700_000_060n,
      updatedAt: 1_700_000_060n,
    };
    // Insert out of category/id sort order to verify deterministic hashHandoverSubject
    store.handoverChecklistItems.push(itemA, itemB);

    const expectedHashForward = hashHandoverSubject({
      engagementId: 'eng_1',
      items: [itemA, itemB],
    });
    const expectedHashReversed = hashHandoverSubject({
      engagementId: 'eng_1',
      items: [itemB, itemA],
    });
    expect(expectedHashForward).toBe(expectedHashReversed);

    let clock = 1_700_000_500;
    const service = createApprovalsService({
      prisma: store.prisma,
      now: () => clock,
    });

    const staleCreate = await service.createApproval(
      'org_1',
      {
        subjectType: 'handover',
        subjectId: 'eng_1',
        kind: 'internal',
        subjectHash: 'sha256:stale-handover-hash',
      },
      { userId: 'usr_1' },
    );
    expect(staleCreate.data).toBeNull();
    expect(staleCreate.error?.httpStatus).toBe(409);
    expect(staleCreate.error?.code).toBe(
      'projects/customers-approval-hash-mismatch',
    );

    const internalCreated = await service.createApproval(
      'org_1',
      { subjectType: 'handover', subjectId: 'eng_1', kind: 'internal' },
      { userId: 'usr_1' },
    );
    expect(internalCreated.error).toBeNull();
    expect(internalCreated.data?.subjectType).toBe('handover');
    expect(internalCreated.data?.subjectId).toBe('eng_1');
    expect(internalCreated.data?.engagementId).toBe('eng_1');
    expect(internalCreated.data?.subjectHash).toBe(expectedHashForward);
    expect(internalCreated.data?.decision).toBe('pending');

    clock = 1_700_000_550;
    const internalDecided = await service.decideApproval(
      'org_1',
      internalCreated.data!.id,
      {
        decision: 'conditional',
        method: 'email',
        exceptions: 'Client requested DNS cutover next Monday',
      },
      { userId: 'usr_2' },
    );
    expect(internalDecided.error).toBeNull();
    expect(internalDecided.data?.decision).toBe('conditional');
    expect(internalDecided.data?.engagementId).toBe('eng_1');
    expect(internalDecided.data?.exceptions).toBe(
      'Client requested DNS cutover next Monday',
    );

    // Complete itemB -> hash changes, create + approve client handover sign-off
    itemB.status = 'completed';
    itemB.completedByUserId = 'usr_2';
    itemB.completedAt = 1_700_000_600n;
    itemB.updatedAt = 1_700_000_600n;
    const updatedHash = hashHandoverSubject({
      engagementId: 'eng_1',
      items: [itemA, itemB],
    });
    expect(updatedHash).not.toBe(expectedHashForward);

    clock = 1_700_000_650;
    const clientCreated = await service.createApproval(
      'org_1',
      {
        subjectType: 'handover',
        subjectId: 'eng_1',
        kind: 'client',
        subjectHash: updatedHash,
      },
      { userId: 'usr_1' },
    );
    expect(clientCreated.error).toBeNull();
    expect(clientCreated.data?.subjectHash).toBe(updatedHash);

    clock = 1_700_000_700;
    const clientDecided = await service.decideApproval(
      'org_1',
      clientCreated.data!.id,
      { decision: 'approved', method: 'email' },
      { userId: 'usr_3' },
    );
    expect(clientDecided.error).toBeNull();
    expect(clientDecided.data?.decision).toBe('approved');

    const listedAllForEng = await service.listApprovals('org_1', {
      engagementId: 'eng_1',
    });
    expect(listedAllForEng.error).toBeNull();
    expect(listedAllForEng.data?.items.map((a) => a.id)).toEqual([
      clientCreated.data!.id,
      internalCreated.data!.id,
    ]);

    const listedHandoverOnly = await service.listApprovals('org_1', {
      engagementId: 'eng_1',
      subjectType: 'handover',
    });
    expect(listedHandoverOnly.error).toBeNull();
    expect(listedHandoverOnly.data?.totalCount).toBe(2);

    const listedOtherEng = await service.listApprovals('org_1', {
      engagementId: 'eng_2',
      subjectType: 'handover',
    });
    expect(listedOtherEng.error).toBeNull();
    expect(listedOtherEng.data?.items).toEqual([]);
  });

  it('rejects handover approval decision with 409 when checklist items change after request', async () => {
    const store = createFakePrisma();
    store.engagements.push({ id: 'eng_1', tenantId: 'ten_1' });
    store.handoverChecklistItems.push({
      id: 'hcl_1',
      tenantId: 'ten_1',
      engagementId: 'eng_1',
      category: 'hosting',
      title: 'Hosting account transferred',
      status: 'pending',
      required: true,
      vaultPointer: null,
      documentationUrl: null,
      projectsDocId: null,
      storageFileId: null,
      notes: null,
      completedByUserId: null,
      completedAt: null,
      revision: 0,
      createdAt: 1_700_000_100n,
      updatedAt: 1_700_000_100n,
    });

    const service = createApprovalsService({
      prisma: store.prisma,
      now: () => 1_700_000_500,
    });

    const created = await service.createApproval(
      'org_1',
      { subjectType: 'handover', subjectId: 'eng_1', kind: 'client' },
      { userId: 'usr_1' },
    );
    expect(created.error).toBeNull();

    // Mutate checklist after approval was requested
    store.handoverChecklistItems[0]!.status = 'completed';

    const decided = await service.decideApproval(
      'org_1',
      created.data!.id,
      { decision: 'approved', method: 'email' },
      { userId: 'usr_2' },
    );
    expect(decided.data).toBeNull();
    expect(decided.error?.httpStatus).toBe(409);
    expect(decided.error?.code).toBe(
      'projects/customers-approval-hash-mismatch',
    );
  });

  it('validates conditional exceptions rules and enforces tenant isolation on get and list', async () => {
    const store = createFakePrisma();
    store.scopeBaselines.push(
      makeBaseline({ id: 'sb_eng1', engagementId: 'eng_1', tenantId: 'ten_1' }),
      makeBaseline({ id: 'sb_eng2', engagementId: 'eng_2', tenantId: 'ten_1' }),
      makeBaseline({
        id: 'sb_ten2',
        engagementId: 'eng_other',
        tenantId: 'ten_2',
      }),
    );
    store.changeOrders.push(
      makeChangeOrder({ id: 'co_eng1', engagementId: 'eng_1', tenantId: 'ten_1' }),
    );

    let tick = 1_700_000_500;
    const service = createApprovalsService({
      prisma: store.prisma,
      now: () => tick,
    });

    const a1 = await service.createApproval(
      'org_1',
      { subjectType: 'scope_baseline', subjectId: 'sb_eng1', kind: 'internal' },
      { userId: 'usr_1' },
    );
    tick += 10;
    const a2 = await service.createApproval(
      'org_1',
      { subjectType: 'change_order', subjectId: 'co_eng1', kind: 'client' },
      { userId: 'usr_1' },
    );
    tick += 10;
    await service.createApproval(
      'org_1',
      { subjectType: 'scope_baseline', subjectId: 'sb_eng2', kind: 'client' },
      { userId: 'usr_1' },
    );

    // Conditional without exceptions fails 400
    const missingExceptions = await service.decideApproval(
      'org_1',
      a1.data!.id,
      { decision: 'conditional', method: 'email' },
      { userId: 'usr_2' },
    );
    expect(missingExceptions.error?.httpStatus).toBe(400);

    // Approved with non-null exceptions fails 400
    const extraExceptions = await service.decideApproval(
      'org_1',
      a1.data!.id,
      {
        decision: 'approved',
        method: 'upload',
        exceptions: 'Should not be allowed on approved',
      },
      { userId: 'usr_2' },
    );
    expect(extraExceptions.error?.httpStatus).toBe(400);

    // Filter list by engagementId
    const byEngagement = await service.listApprovals('org_1', {
      engagementId: 'eng_1',
    });
    expect(byEngagement.error).toBeNull();
    expect(byEngagement.data?.totalCount).toBe(2);
    expect(byEngagement.data?.items.map((i) => i.id)).toEqual([
      a2.data!.id,
      a1.data!.id,
    ]);

    // Empty engagement short-circuit
    const emptyEngagement = await service.listApprovals('org_1', {
      engagementId: 'eng_nonexistent',
    });
    expect(emptyEngagement.data).toMatchObject({
      items: [],
      hasMore: false,
      totalCount: 0,
    });

    // Cross-tenant get is isolated
    const crossTenantGet = await service.getApproval('org_2', a1.data!.id);
    expect(crossTenantGet.error?.httpStatus).toBe(404);
    expect(crossTenantGet.error?.code).toBe(
      'projects/customers-approval-not-found',
    );
  });
});

describe('approvals HTTP routes', () => {
  const closers: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (closers.length > 0) {
      const close = closers.pop();
      if (close) {
        await close();
      }
    }
  });

  it('mounts POST/GET /approvals and POST /approvals/:approvalId/decide end-to-end', async () => {
    const store = createFakePrisma();
    store.scopeBaselines.push(makeBaseline());
    store.changeOrders.push(makeChangeOrder());

    const helpers = createMockCloudHelpers();
    const server = await startTestServer(helpers, store.prisma);
    closers.push(server.close);

    // 1. Create baseline approval via POST /approvals
    const createResp = await fetch(`${server.baseUrl}/approvals`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer token_ok',
        'content-type': 'application/json',
        'x-organization-id': 'org_1',
        'x-actor-user-id': 'usr_creator',
      },
      body: JSON.stringify({
        subjectType: 'scope_baseline',
        subjectId: 'sb_1',
        kind: 'client',
        approverContactId: 'cnt_1',
      }),
    });
    expect(createResp.status).toBe(201);
    const createdJson = (await createResp.json()) as {
      data: {
        id: string;
        decision: string;
        engagementId: string;
      };
      error: null;
    };
    expect(createdJson.error).toBeNull();
    expect(createdJson.data.decision).toBe('pending');
    expect(createdJson.data.engagementId).toBe('eng_1');

    // 2. GET /approvals with engagementId filter
    const listResp = await fetch(
      `${server.baseUrl}/approvals?engagementId=eng_1`,
      {
        headers: {
          authorization: 'Bearer token_ok',
          'x-organization-id': 'org_1',
        },
      },
    );
    expect(listResp.status).toBe(200);
    const listJson = (await listResp.json()) as {
      data: {
        object: string;
        data: Array<{ id: string }>;
        total_count: number;
        has_more: boolean;
      };
      error: null;
    };
    expect(listJson.error).toBeNull();
    expect(listJson.data.object).toBe('list');
    expect(listJson.data.total_count).toBe(1);
    expect(listJson.data.data[0].id).toBe(createdJson.data.id);

    // 3. GET /approvals/:approvalId
    const getResp = await fetch(
      `${server.baseUrl}/approvals/${createdJson.data.id}`,
      {
        headers: {
          authorization: 'Bearer token_ok',
          'x-organization-id': 'org_1',
        },
      },
    );
    expect(getResp.status).toBe(200);
    const getJson = (await getResp.json()) as {
      data: { id: string };
      error: null;
    };
    expect(getJson.data.id).toBe(createdJson.data.id);

    // 4. Reject portal decision via route with 403
    const portalResp = await fetch(
      `${server.baseUrl}/approvals/${createdJson.data.id}/decide`,
      {
        method: 'POST',
        headers: {
          authorization: 'Bearer token_ok',
          'content-type': 'application/json',
          'x-organization-id': 'org_1',
          'x-actor-user-id': 'usr_internal',
        },
        body: JSON.stringify({
          decision: 'approved',
          method: 'portal',
        }),
      },
    );
    expect(portalResp.status).toBe(403);
    const portalJson = (await portalResp.json()) as {
      data: null;
      error: { code: string };
    };
    expect(portalJson.error.code).toBe('projects/customers-approval-not-allowed');

    // 5. Reject agent decision via x-issue-actor-type=agent with 403
    const agentResp = await fetch(
      `${server.baseUrl}/approvals/${createdJson.data.id}/decide`,
      {
        method: 'POST',
        headers: {
          authorization: 'Bearer token_ok',
          'content-type': 'application/json',
          'x-organization-id': 'org_1',
          'x-actor-user-id': 'usr_internal',
          'x-issue-actor-type': 'agent',
        },
        body: JSON.stringify({
          decision: 'approved',
          method: 'upload',
        }),
      },
    );
    expect(agentResp.status).toBe(403);

    // 6. Decide baseline approval internally with upload -> 200 & sets ScopeBaseline.approvalId
    const decideResp = await fetch(
      `${server.baseUrl}/approvals/${createdJson.data.id}/decide`,
      {
        method: 'POST',
        headers: {
          authorization: 'Bearer token_ok',
          'content-type': 'application/json',
          'x-organization-id': 'org_1',
          'x-actor-user-id': 'usr_internal',
        },
        body: JSON.stringify({
          decision: 'approved',
          method: 'upload',
          evidenceFileId: 'fil_1',
        }),
      },
    );
    expect(decideResp.status).toBe(200);
    expect(store.scopeBaselines[0].approvalId).toBe(createdJson.data.id);

    // 7. Double decision -> 409
    const doubleResp = await fetch(
      `${server.baseUrl}/approvals/${createdJson.data.id}/decide`,
      {
        method: 'POST',
        headers: {
          authorization: 'Bearer token_ok',
          'content-type': 'application/json',
          'x-organization-id': 'org_1',
          'x-actor-user-id': 'usr_internal',
        },
        body: JSON.stringify({
          decision: 'approved',
          method: 'upload',
        }),
      },
    );
    expect(doubleResp.status).toBe(409);

    // 8. ChangeOrder stale hash -> 409 via route
    const coCreateResp = await fetch(`${server.baseUrl}/approvals`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer token_ok',
        'content-type': 'application/json',
        'x-organization-id': 'org_1',
        'x-actor-user-id': 'usr_creator',
      },
      body: JSON.stringify({
        subjectType: 'change_order',
        subjectId: 'co_1',
        kind: 'client',
      }),
    });
    expect(coCreateResp.status).toBe(201);
    const coApproval = (await coCreateResp.json()) as {
      data: { id: string };
      error: null;
    };

    store.changeOrders[0].quoteId = 'qt_modified';
    const staleResp = await fetch(
      `${server.baseUrl}/approvals/${coApproval.data.id}/decide`,
      {
        method: 'POST',
        headers: {
          authorization: 'Bearer token_ok',
          'content-type': 'application/json',
          'x-organization-id': 'org_1',
          'x-actor-user-id': 'usr_internal',
        },
        body: JSON.stringify({
          decision: 'approved',
          method: 'in_person',
        }),
      },
    );
    expect(staleResp.status).toBe(409);
  });

  it('enforces auth scope, module gating, delegation blocks, and header spoofing checks on routes', async () => {
    const store = createFakePrisma();
    store.scopeBaselines.push(makeBaseline());

    const helpers = createMockCloudHelpers({
      allowedModules: ['customers'],
    });
    const server = await startTestServer(helpers, store.prisma);
    closers.push(server.close);

    // Missing Bearer token -> 401
    const unauthResp = await fetch(`${server.baseUrl}/approvals`);
    expect(unauthResp.status).toBe(401);

    // Forbidden token -> 403
    const forbiddenResp = await fetch(`${server.baseUrl}/approvals`, {
      headers: { authorization: 'Bearer forbidden' },
    });
    expect(forbiddenResp.status).toBe(403);

    // Create pending approval with session auth
    const service = createApprovalsService({ prisma: store.prisma });
    const pending = await service.createApproval(
      'org_1',
      { subjectType: 'scope_baseline', subjectId: 'sb_1', kind: 'internal' },
      { userId: 'usr_1' },
    );

    // Session/header user mismatch -> 403
    const spoofResp = await fetch(
      `${server.baseUrl}/approvals/${pending.data!.id}/decide`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-test-session-user': 'usr_real',
          'x-test-session-org': 'org_1',
          'x-actor-user-id': 'usr_spoofed',
        },
        body: JSON.stringify({ decision: 'approved', method: 'upload' }),
      },
    );
    expect(spoofResp.status).toBe(403);

    // Worker delegation -> 403
    const delegationResp = await fetch(
      `${server.baseUrl}/approvals/${pending.data!.id}/decide`,
      {
        method: 'POST',
        headers: {
          authorization: 'Bearer token_ok',
          'content-type': 'application/json',
          'x-organization-id': 'org_1',
          'x-actor-user-id': 'usr_1',
          'x-test-delegation': '1',
        },
        body: JSON.stringify({ decision: 'approved', method: 'upload' }),
      },
    );
    expect(delegationResp.status).toBe(403);

    // Disabled module -> 403
    const blockedHelpers = createMockCloudHelpers({ allowedModules: [] });
    const blockedServer = await startTestServer(blockedHelpers, store.prisma);
    closers.push(blockedServer.close);

    const moduleResp = await fetch(`${blockedServer.baseUrl}/approvals`, {
      headers: {
        authorization: 'Bearer token_ok',
        'x-organization-id': 'org_1',
      },
    });
    expect(moduleResp.status).toBe(403);
  });

  it('resolves organizationId from req.params.organizationId and requests projects.platform.manage scope', async () => {
    const store = createFakePrisma();
    store.scopeBaselines.push(makeBaseline());

    const seenScopes: string[] = [];
    const helpers = createMockCloudHelpers({
      allowScope(req, scope) {
        seenScopes.push(scope);
        if (req.headers.authorization !== 'Bearer token_ok') {
          return { ok: false, reason: 'missing_token' };
        }
        return scope === 'projects.platform.manage'
          ? { ok: true }
          : { ok: false, reason: 'forbidden' };
      },
    });

    const server = await startTestServer(
      helpers,
      store.prisma,
      1_700_000_500,
      '/v1/organizations/:organizationId/x/customers',
    );
    closers.push(server.close);

    const createResp = await fetch(
      `${server.baseUrl}/v1/organizations/org_1/x/customers/approvals`,
      {
        method: 'POST',
        headers: {
          authorization: 'Bearer token_ok',
          'content-type': 'application/json',
          'x-actor-user-id': 'usr_org_param',
        },
        body: JSON.stringify({
          subjectType: 'scope_baseline',
          subjectId: 'sb_1',
          kind: 'internal',
        }),
      },
    );
    expect(createResp.status).toBe(201);

    const listResp = await fetch(
      `${server.baseUrl}/v1/organizations/org_1/x/customers/approvals`,
      {
        headers: {
          authorization: 'Bearer token_ok',
        },
      },
    );
    expect(listResp.status).toBe(200);
    expect(seenScopes).toEqual([
      'projects.platform.manage',
      'projects.platform.manage',
    ]);
  });
});
