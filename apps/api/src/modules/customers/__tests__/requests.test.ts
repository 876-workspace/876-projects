import express, { type Router } from 'express';
import http from 'node:http';
import { describe, expect, it } from 'vitest';
import type { ClientRequest, PrismaClient } from '../../../db/generated/prisma/client.js';
import type { CustomersRouterHelpers } from '../kernel/host.js';
import type {
  CustomersBilling,
  CustomersBillingCustomer,
  CustomersBillingCustomerContact,
} from '../billing.js';
import type {
  CustomersCrm,
  CustomersCrmCustomer,
  CustomersCrmNote,
  CustomersCrmRequest,
} from '../crm.js';
import { hasPendingClientRequests } from '../requests.repository.js';
import { mountClientRequestRoutes } from '../requests.routes.js';
import { createClientRequestsService } from '../requests.service.js';

interface FakeTenant {
  id: string;
  organizationId: string;
}

interface FakeProject {
  id: string;
  tenantId: string;
  name: string;
  key: string;
  archivedAt: bigint | null;
}

interface FakeEngagement {
  id: string;
  tenantId: string;
  billingCustomerId: string;
  status: string;
}

interface FakeChangeOrder {
  id: string;
  tenantId: string;
  engagementId: string;
  status: string;
}

interface FakePrismaState {
  tenants: FakeTenant[];
  projects: FakeProject[];
  engagements: FakeEngagement[];
  changeOrders: FakeChangeOrder[];
  clientRequests: ClientRequest[];
  beforeCreateHook?: ((row: ClientRequest, state: FakePrismaState) => void) | undefined;
}

function makeUniqueError(target: string): Error & { code: string } {
  const err = new Error(`Unique constraint failed on ${target}`) as Error & { code: string };
  err.code = 'P2002';
  return err;
}

function selectFields<T extends Record<string, unknown>>(
  row: T,
  select?: Record<string, boolean>,
): Record<string, unknown> {
  if (!select) {
    return { ...row };
  }
  const result: Record<string, unknown> = {};
  for (const [key, enabled] of Object.entries(select)) {
    if (enabled) {
      result[key] = row[key];
    }
  }
  return result;
}

function matchesClientRequestWhere(
  row: ClientRequest,
  where?: Record<string, unknown>,
): boolean {
  if (!where) {
    return true;
  }
  if (where.id !== undefined && row.id !== where.id) {
    return false;
  }
  if (where.tenantId !== undefined && row.tenantId !== where.tenantId) {
    return false;
  }
  if (where.engagementId !== undefined && row.engagementId !== where.engagementId) {
    return false;
  }
  if (where.billingCustomerId !== undefined && row.billingCustomerId !== where.billingCustomerId) {
    return false;
  }
  if (where.disposition !== undefined && row.disposition !== where.disposition) {
    return false;
  }
  if (where.classification !== undefined && row.classification !== where.classification) {
    return false;
  }
  if (where.crmRequestId !== undefined && row.crmRequestId !== where.crmRequestId) {
    return false;
  }
  return true;
}

function createFakePrisma() {
  const state: FakePrismaState = {
    tenants: [
      { id: 'ten_1', organizationId: 'org_1' },
      { id: 'ten_2', organizationId: 'org_2' },
    ],
    projects: [
      { id: 'prj_1', tenantId: 'ten_1', name: 'Website Rebuild', key: 'WEB', archivedAt: null },
      { id: 'prj_arch', tenantId: 'ten_1', name: 'Archived', key: 'ARC', archivedAt: 1000n },
      { id: 'prj_2', tenantId: 'ten_2', name: 'Other Tenant', key: 'OTH', archivedAt: null },
    ],
    engagements: [
      { id: 'eng_1', tenantId: 'ten_1', billingCustomerId: 'cus_1', status: 'active' },
      { id: 'eng_other_cus', tenantId: 'ten_1', billingCustomerId: 'cus_2', status: 'active' },
      { id: 'eng_2', tenantId: 'ten_2', billingCustomerId: 'cus_t2', status: 'active' },
    ],
    changeOrders: [
      { id: 'cho_1', tenantId: 'ten_1', engagementId: 'eng_1', status: 'draft' },
      { id: 'cho_other_cus', tenantId: 'ten_1', engagementId: 'eng_other_cus', status: 'draft' },
      { id: 'cho_2', tenantId: 'ten_2', engagementId: 'eng_2', status: 'draft' },
    ],
    clientRequests: [],
  };

  function buildDelegate(
    readRows: () => ClientRequest[],
    writeRows: () => ClientRequest[],
    isTx: boolean,
  ) {
    return {
      tenant: {
        async findUnique(args: { where: { organizationId?: string; id?: string } }) {
          return (
            state.tenants.find(
              (t) =>
                (args.where.organizationId === undefined ||
                  t.organizationId === args.where.organizationId) &&
                (args.where.id === undefined || t.id === args.where.id),
            ) ?? null
          );
        },
      },
      project: {
        async findFirst(args: {
          where: { id?: string; tenantId?: string; archivedAt?: bigint | null };
          select?: Record<string, boolean>;
        }) {
          const found =
            state.projects.find(
              (p) =>
                (args.where.id === undefined || p.id === args.where.id) &&
                (args.where.tenantId === undefined || p.tenantId === args.where.tenantId) &&
                (args.where.archivedAt === undefined || p.archivedAt === args.where.archivedAt),
            ) ?? null;
          return found ? selectFields(found as unknown as Record<string, unknown>, args.select) : null;
        },
        async findMany(args: {
          where: { tenantId?: string; id?: { in?: string[] }; archivedAt?: bigint | null };
          select?: Record<string, boolean>;
        }) {
          const ids = args.where.id && args.where.id.in ? args.where.id.in : null;
          return state.projects
            .filter(
              (p) =>
                (args.where.tenantId === undefined || p.tenantId === args.where.tenantId) &&
                (ids === null || ids.includes(p.id)) &&
                (args.where.archivedAt === undefined || p.archivedAt === args.where.archivedAt),
            )
            .map((p) => selectFields(p as unknown as Record<string, unknown>, args.select));
        },
      },
      engagement: {
        async findFirst(args: {
          where: { id?: string; tenantId?: string };
          select?: Record<string, boolean>;
        }) {
          const found =
            state.engagements.find(
              (e) =>
                (args.where.id === undefined || e.id === args.where.id) &&
                (args.where.tenantId === undefined || e.tenantId === args.where.tenantId),
            ) ?? null;
          return found ? selectFields(found as unknown as Record<string, unknown>, args.select) : null;
        },
      },
      changeOrder: {
        async findFirst(args: {
          where: { id?: string; tenantId?: string };
          select?: Record<string, boolean>;
        }) {
          const found =
            state.changeOrders.find(
              (co) =>
                (args.where.id === undefined || co.id === args.where.id) &&
                (args.where.tenantId === undefined || co.tenantId === args.where.tenantId),
            ) ?? null;
          return found ? selectFields(found as unknown as Record<string, unknown>, args.select) : null;
        },
      },
      clientRequest: {
        async aggregate(args: { where: { tenantId: string } }) {
          let maxNum: number | null = null;
          for (const row of readRows()) {
            if (row.tenantId === args.where.tenantId) {
              if (maxNum === null || row.number > maxNum) {
                maxNum = row.number;
              }
            }
          }
          return { _max: { number: maxNum } };
        },
        async findFirst(args: { where?: Record<string, unknown> }) {
          const found = readRows().find((r) => matchesClientRequestWhere(r, args.where));
          return found ? { ...found } : null;
        },
        async findUnique(args: {
          where: {
            id?: string;
            tenantId_id?: { tenantId: string; id: string };
            tenantId_crmRequestId?: { tenantId: string; crmRequestId: string };
          };
        }) {
          const rows = readRows();
          let found: ClientRequest | undefined;
          if (args.where.tenantId_crmRequestId) {
            const { tenantId, crmRequestId } = args.where.tenantId_crmRequestId;
            found = rows.find((r) => r.tenantId === tenantId && r.crmRequestId === crmRequestId);
          } else if (args.where.tenantId_id) {
            const { tenantId, id } = args.where.tenantId_id;
            found = rows.find((r) => r.tenantId === tenantId && r.id === id);
          } else if (args.where.id) {
            found = rows.find((r) => r.id === args.where.id);
          }
          return found ? { ...found } : null;
        },
        async findMany(args: {
          where?: Record<string, unknown>;
          take?: number;
          skip?: number;
        }) {
          const filtered = readRows()
            .filter((r) => matchesClientRequestWhere(r, args.where))
            .sort((a, b) => {
              if (b.createdAt !== a.createdAt) {
                return Number(b.createdAt - a.createdAt);
              }
              return b.number - a.number;
            });
          const start = args.skip ?? 0;
          const end = args.take !== undefined ? start + args.take : undefined;
          return filtered.slice(start, end).map((r) => ({ ...r }));
        },
        async count(args: { where?: Record<string, unknown> }) {
          return readRows().filter((r) => matchesClientRequestWhere(r, args.where)).length;
        },
        async create(args: {
          data: Omit<ClientRequest, 'aiAssessment'> & {
            aiAssessment?: ClientRequest['aiAssessment'];
          };
        }) {
          const row: ClientRequest = {
            ...args.data,
            aiAssessment: args.data.aiAssessment ?? null,
          };
          if (state.beforeCreateHook && isTx) {
            state.beforeCreateHook(row, state);
          }
          const rows = readRows();
          if (rows.some((r) => r.id === row.id)) {
            throw makeUniqueError('id');
          }
          if (rows.some((r) => r.tenantId === row.tenantId && r.number === row.number)) {
            throw makeUniqueError('tenantId_number');
          }
          if (
            row.crmRequestId !== null &&
            rows.some((r) => r.tenantId === row.tenantId && r.crmRequestId === row.crmRequestId)
          ) {
            throw makeUniqueError('tenantId_crmRequestId');
          }
          writeRows().push(row);
          return { ...row };
        },
        async update(args: {
          where: { tenantId_id: { tenantId: string; id: string } };
          data: Partial<ClientRequest>;
        }) {
          const target = writeRows();
          let index = target.findIndex(
            (r) =>
              r.tenantId === args.where.tenantId_id.tenantId &&
              r.id === args.where.tenantId_id.id,
          );
          if (index < 0 && isTx) {
            const committed = state.clientRequests.find(
              (r) =>
                r.tenantId === args.where.tenantId_id.tenantId &&
                r.id === args.where.tenantId_id.id,
            );
            if (committed) {
              target.push({ ...committed });
              index = target.length - 1;
            }
          }
          if (index < 0) {
            throw new Error('Record not found for update.');
          }
          const updated: ClientRequest = {
            ...target[index],
            ...args.data,
          };
          target[index] = updated;
          return { ...updated };
        },
      },
    };
  }

  const root = buildDelegate(
    () => state.clientRequests,
    () => state.clientRequests,
    false,
  );
  const prisma = {
    ...root,
    async $transaction<T>(fn: (tx: PrismaClient) => Promise<T>): Promise<T> {
      const staged: ClientRequest[] = [];
      const txClient = buildDelegate(
        () => [...state.clientRequests, ...staged],
        () => staged,
        true,
      );
      const result = await fn(txClient as unknown as PrismaClient);
      for (const row of staged) {
        const existingIndex = state.clientRequests.findIndex((r) => r.id === row.id);
        if (existingIndex >= 0) {
          state.clientRequests[existingIndex] = row;
        } else {
          state.clientRequests.push(row);
        }
      }
      return result;
    },
  };

  return {
    state,
    prisma: prisma as unknown as PrismaClient,
  };
}

function makeContact(id: string, firstName: string, email: string): CustomersBillingCustomerContact {
  return {
    object: 'contact',
    id,
    userId: null,
    salutation: null,
    firstName,
    lastName: 'Client',
    email,
    workPhone: null,
    mobilePhone: null,
    isPrimary: true,
  };
}

function createFakeBilling(): {
  billing: CustomersBilling;
  customers: Map<string, CustomersBillingCustomer>;
} {
  const cnt1 = makeContact('cnt_1', 'Alice', 'alice@acme.example');
  const cnt2 = makeContact('cnt_2', 'Bob', 'bob@beta.example');

  const customers = new Map<string, CustomersBillingCustomer>([
    [
      'cus_1',
      {
        object: 'customer',
        id: 'cus_1',
        customerType: 'BUSINESS',
        organizationId: 'org_1',
        userId: null,
        externalReference: null,
        name: 'Acme Studio',
        organizationName: 'Acme Studio',
        email: 'billing@acme.example',
        phone: null,
        status: 'active',
        primaryContact: cnt1,
      },
    ],
    [
      'cus_2',
      {
        object: 'customer',
        id: 'cus_2',
        customerType: 'BUSINESS',
        organizationId: 'org_1',
        userId: null,
        externalReference: null,
        name: 'Beta Corp',
        organizationName: 'Beta Corp',
        email: 'ap@beta.example',
        phone: null,
        status: 'active',
        primaryContact: cnt2,
      },
    ],
    [
      'cus_t2',
      {
        object: 'customer',
        id: 'cus_t2',
        customerType: 'BUSINESS',
        organizationId: 'org_2',
        userId: null,
        externalReference: null,
        name: 'Tenant Two Customer',
        organizationName: 'Tenant Two Customer',
        email: 't2@example',
        phone: null,
        status: 'active',
        primaryContact: null,
      },
    ],
  ]);

  const contactsByCustomer = new Map<string, CustomersBillingCustomerContact[]>([
    ['cus_1', [cnt1]],
    ['cus_2', [cnt2]],
    ['cus_t2', []],
  ]);

  const billing: CustomersBilling = {
    createClient() {
      return {
        customers: {
          async retrieve(organizationId, customerId) {
            const customer = customers.get(customerId);
            if (!customer) {
              return {
                data: null,
                error: {
                  code: 'billing/customer-not-found',
                  message: `Customer ${customerId} not found in ${organizationId}`,
                  status: 404,
                },
              };
            }
            return { data: customer, error: null };
          },
          async list(_organizationId, params) {
            const ids = params && params.ids ? params.ids : Array.from(customers.keys());
            const data = ids
              .map((id) => customers.get(id))
              .filter((item): item is CustomersBillingCustomer => item !== undefined);
            return {
              data: {
                object: 'list',
                data,
                has_more: false,
                total_count: data.length,
                url: '/customers',
              },
              error: null,
            };
          },
          contacts: {
            async list(_organizationId, customerId) {
              return {
                data: { data: contactsByCustomer.get(customerId) ?? [] },
                error: null,
              };
            },
          },
        },
      };
    },
  };

  return { billing, customers };
}

function createFakeCrm() {
  const requests = new Map<string, CustomersCrmRequest>([
    [
      'org_1:crm_req_1',
      {
        object: 'request',
        id: 'crm_req_1',
        tenantId: 'ten_1',
        customerId: 'crm_cus_1',
        number: 101,
        subject: 'Header alignment glitch',
        status: 'OPEN',
        channel: 'EMAIL',
        requesterUserId: null,
        requesterContactId: 'cnt_1',
        createdAt: 1700000000,
        updatedAt: 1700000000,
      },
    ],
  ]);

  const notes = new Map<string, CustomersCrmNote[]>([
    [
      'org_1:crm_req_1',
      [
        {
          object: 'request_note',
          id: 'crm_note_1',
          tenantId: 'ten_1',
          requestId: 'crm_req_1',
          body: 'Screenshot attached on mobile viewport.',
          authorId: 'cnt_1',
          internal: false,
          visibility: 'PUBLIC',
          kind: 'NOTE',
        },
      ],
    ],
  ]);

  const crmCustomers = new Map<string, CustomersCrmCustomer>([
    [
      'org_1:crm_cus_1',
      {
        object: 'customer_profile',
        profile: {
          id: 'crm_cus_1',
          tenantId: 'ten_1',
          billingCustomerId: 'cus_1',
          status: 'ACTIVE',
        },
        customer: {
          id: 'cus_1',
          name: 'Acme Studio',
        },
      },
    ],
  ]);

  let outageError: Error | null = null;

  const crm: CustomersCrm = {
    requests: {
      async retrieve(organizationId, id) {
        if (outageError) {
          throw outageError;
        }
        const req = requests.get(`${organizationId}:${id}`);
        if (!req) {
          return {
            data: null,
            error: {
              code: 'crm/request-not-found',
              message: 'Request not found in CRM.',
              status: 404,
            },
          };
        }
        return { data: req, error: null };
      },
    },
    requestNotes: {
      async list(organizationId, requestId) {
        if (outageError) {
          throw outageError;
        }
        const key = `${organizationId}:${requestId}`;
        const data = notes.get(key) ?? [];
        return {
          data: {
            object: 'list',
            data,
            has_more: false,
            total_count: data.length,
            url: `/requests/${requestId}/notes`,
          },
          error: null,
        };
      },
    },
    customers: {
      async retrieve(organizationId, id) {
        if (outageError) {
          throw outageError;
        }
        const found = crmCustomers.get(`${organizationId}:${id}`);
        if (!found) {
          return {
            data: null,
            error: {
              code: 'crm/customer-not-found',
              message: 'CRM customer profile not found.',
              status: 404,
            },
          };
        }
        return { data: found, error: null };
      },
    },
  };

  return {
    crm,
    requests,
    notes,
    crmCustomers,
    setOutage(error: Error | null) {
      outageError = error;
    },
  };
}

function createFakeCloudHelpers(initial?: {
  customersModuleEnabled?: boolean;
  denyScope?: boolean;
  unauthorized?: boolean;
}) {
  const options = {
    customersModuleEnabled: true,
    denyScope: false,
    unauthorized: false,
    ...initial,
  };

  const helpers: CustomersRouterHelpers = {
    requireInternalKey(_req, res, next) {
      if (options.unauthorized) {
        res.status(401).json({
          data: null,
          error: { code: 'projects/unauthorized', message: 'Unauthorized' },
        });
        return;
      }
      next();
    },
    async authorizeProjectsScope(_req, _scope) {
      if (options.unauthorized) {
        return { ok: false, reason: 'missing' };
      }
      if (options.denyScope) {
        return { ok: false, reason: 'forbidden' };
      }
      return { ok: true };
    },
    createRouter(): Router {
      return express.Router({ mergeParams: true });
    },
    requireModules(...modules: string[]) {
      return (_req, res, next) => {
        if (modules.includes('customers') && !options.customersModuleEnabled) {
          res.status(403).json({
            data: null,
            error: {
              code: 'projects/module-disabled',
              message: 'Module customers is disabled.',
            },
          });
          return;
        }
        next();
      };
    },
  };

  return { helpers, options };
}

async function startRouteServer(
  helpers: CustomersRouterHelpers,
  setupRouter: (router: Router) => void,
  injectLocals?: (req: express.Request, res: express.Response, next: express.NextFunction) => void,
): Promise<{ origin: string; close: () => Promise<void> }> {
  const app = express();
  if (injectLocals) {
    app.use(injectLocals);
  }
  const router = helpers.createRouter();
  setupRouter(router);
  app.use('/v1/organizations/:organizationId/x/customers', router);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  return {
    origin: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        });
      }),
  };
}

describe('ClientRequestsService (Phase 03b)', () => {
  it('creates direct requests with sequential tenant numbers and enforces D06/D08 at intake', async () => {
    const { prisma } = createFakePrisma();
    const { billing } = createFakeBilling();
    const service = createClientRequestsService({ prisma, billing });

    const r1 = await service.createDirectRequest('org_1', {
      billingCustomerId: 'cus_1',
      subject: 'Add SSO button',
      body: 'Please add Google login on the portal header.',
      requesterContactId: 'cnt_1',
      engagementId: 'eng_1',
      projectId: 'prj_1',
      classification: 'feature',
    });
    expect(r1.error).toBeNull();
    if (r1.error !== null) return;

    expect(r1.data.id).toMatch(/^crq_[0-9a-f]{32}$/);
    expect(r1.data.number).toBe(1);
    expect(r1.data.crmRequestId).toBeNull();
    expect(r1.data.subject).toBe('Add SSO button');
    expect(r1.data.body).toBe('Please add Google login on the portal header.');
    expect(r1.data.disposition).toBe('pending');
    expect(r1.data.decidedByUserId).toBeNull();
    expect(r1.data.decidedAt).toBeNull();
    expect(r1.data.billingCustomer).toMatchObject({ id: 'cus_1', name: 'Acme Studio' });
    expect(r1.data.project).toEqual({ id: 'prj_1', name: 'Website Rebuild', key: 'WEB' });

    const r2 = await service.createDirectRequest('org_1', {
      billingCustomerId: 'cus_2',
      subject: 'Second item',
      body: 'Details here.',
    });
    expect(r2.error).toBeNull();
    if (r2.error === null) {
      expect(r2.data.number).toBe(2);
      expect(r2.data.classification).toBe('inquiry');
    }

    const otherTenant = await service.createDirectRequest('org_2', {
      billingCustomerId: 'cus_t2',
      subject: 'Tenant 2 item',
      body: 'Isolated sequence.',
      engagementId: 'eng_2',
      projectId: 'prj_2',
    });
    expect(otherTenant.error).toBeNull();
    if (otherTenant.error === null) {
      expect(otherTenant.data.number).toBe(1);
    }

    const badContact = await service.createDirectRequest('org_1', {
      billingCustomerId: 'cus_1',
      subject: 'Bad contact',
      body: 'Should fail contact check.',
      requesterContactId: 'cnt_missing',
    });
    expect(badContact.error).not.toBeNull();
    if (badContact.error !== null) {
      expect(badContact.error.httpStatus).toBe(404);
      expect(badContact.error.code).toBe('projects/customers-contact-not-found');
      expect(badContact.error.param).toBe('requesterContactId');
    }

    const emptySubject = await service.createDirectRequest('org_1', {
      billingCustomerId: 'cus_1',
      subject: '   ',
      body: 'Valid body',
    });
    expect(emptySubject.error).not.toBeNull();
    if (emptySubject.error !== null) {
      expect(emptySubject.error.httpStatus).toBe(400);
      expect(emptySubject.error.code).toBe('projects/invalid-request');
    }

    const spoofDisposition = await service.createDirectRequest('org_1', {
      billingCustomerId: 'cus_1',
      subject: 'Valid subject',
      body: 'Valid body',
      disposition: 'in_scope',
    } as never);
    expect(spoofDisposition.error).not.toBeNull();
    if (spoofDisposition.error !== null) {
      expect(spoofDisposition.error.httpStatus).toBe(400);
      expect(spoofDisposition.error.code).toBe('projects/invalid-request');
    }

    const wrongEngagementCustomer = await service.createDirectRequest('org_1', {
      billingCustomerId: 'cus_1',
      subject: 'Mismatch',
      body: 'Mismatch',
      engagementId: 'eng_other_cus',
    });
    expect(wrongEngagementCustomer.error).not.toBeNull();
    if (wrongEngagementCustomer.error !== null) {
      expect(wrongEngagementCustomer.error.httpStatus).toBe(400);
    }

    const archivedProject = await service.createDirectRequest('org_1', {
      billingCustomerId: 'cus_1',
      subject: 'Archived project',
      body: 'Should fail',
      projectId: 'prj_arch',
    });
    expect(archivedProject.error).not.toBeNull();
    if (archivedProject.error !== null) {
      expect(archivedProject.error.code).toBe('projects/customers-project-not-found');
    }
  });

  it('ingests from CRM idempotently per (tenantId, crmRequestId), handles P2002 race, and respects D06/D16', async () => {
    const { prisma, state } = createFakePrisma();
    const { billing } = createFakeBilling();
    const fakeCrm = createFakeCrm();

    const noCrmService = createClientRequestsService({ prisma, billing });
    const unavailable = await noCrmService.intakeFromCrm('org_1', { crmRequestId: 'crm_req_1' });
    expect(unavailable.error).not.toBeNull();
    if (unavailable.error !== null) {
      expect(unavailable.error.httpStatus).toBe(502);
      expect(unavailable.error.code).toBe('projects/customers-crm-unavailable');
    }

    const crmService = createClientRequestsService({ prisma, billing, crm: fakeCrm.crm });

    const missingInCrm = await crmService.intakeFromCrm('org_1', { crmRequestId: 'crm_req_missing' });
    expect(missingInCrm.error).not.toBeNull();
    if (missingInCrm.error !== null) {
      expect(missingInCrm.error.httpStatus).toBe(404);
      expect(missingInCrm.error.code).toBe('projects/customers-crm-request-not-found');
    }

    const first = await crmService.intakeFromCrm('org_1', {
      crmRequestId: 'crm_req_1',
      engagementId: 'eng_1',
      classification: 'defect',
    });
    expect(first.error).toBeNull();
    if (first.error !== null) return;
    expect(first.data.created).toBe(true);
    expect(first.data.request.crmRequestId).toBe('crm_req_1');
    expect(first.data.request.subject).toBeNull();
    expect(first.data.request.body).toBeNull();
    expect(first.data.request.billingCustomerId).toBe('cus_1');
    expect(first.data.request.requesterContactId).toBe('cnt_1');
    expect(first.data.request.crmRequest).toMatchObject({
      id: 'crm_req_1',
      subject: 'Header alignment glitch',
    });

    const replay = await crmService.intakeFromCrm('org_1', { crmRequestId: 'crm_req_1' });
    expect(replay.error).toBeNull();
    if (replay.error === null) {
      expect(replay.data.created).toBe(false);
      expect(replay.data.request.id).toBe(first.data.request.id);
    }

    // D16: Existing ingested request stays readable and updatable even when CRM is offline or unconfigured.
    fakeCrm.setOutage(new Error('CRM network down'));
    const getWhileOutage = await crmService.getRequest('org_1', first.data.request.id);
    expect(getWhileOutage.error).toBeNull();
    if (getWhileOutage.error === null) {
      expect(getWhileOutage.data.crmRequest).toBeNull();
      expect(getWhileOutage.data.crmNotes).toBeUndefined();
    }

    // D06: Cannot write subject or body onto a CRM-linked ClientRequest.
    const patchBodyAttempt = await crmService.updateRequest('org_1', first.data.request.id, {
      subject: 'Duplicated text',
    });
    expect(patchBodyAttempt.error).not.toBeNull();
    if (patchBodyAttempt.error !== null) {
      expect(patchBodyAttempt.error.httpStatus).toBe(400);
      expect(patchBodyAttempt.error.code).toBe('projects/invalid-request');
    }

    // D16: Live CRM request + notes load cleanly once CRM recovers.
    fakeCrm.setOutage(null);
    const getRecovered = await crmService.getRequest('org_1', first.data.request.id);
    expect(getRecovered.error).toBeNull();
    if (getRecovered.error === null) {
      expect(getRecovered.data.crmRequest).toMatchObject({ id: 'crm_req_1' });
      expect(getRecovered.data.crmNotes).toHaveLength(1);
    }

    // Simulate concurrent P2002 race on (tenantId, crmRequestId) inside $transaction.
    fakeCrm.requests.set('org_1:crm_req_race', {
      object: 'request',
      id: 'crm_req_race',
      tenantId: 'ten_1',
      customerId: 'crm_cus_1',
      subject: 'Race item',
      status: 'OPEN',
      channel: 'PORTAL',
      requesterUserId: null,
      requesterContactId: null,
    });
    let injectedRace = false;
    state.beforeCreateHook = (pendingRow, s) => {
      if (!injectedRace && pendingRow.crmRequestId === 'crm_req_race') {
        injectedRace = true;
        s.clientRequests.push({
          ...pendingRow,
          id: 'crq_00000000000000000000000000000099',
        });
      }
    };
    const raced = await crmService.intakeFromCrm('org_1', { crmRequestId: 'crm_req_race' });
    state.beforeCreateHook = undefined;
    expect(raced.error).toBeNull();
    if (raced.error === null) {
      expect(raced.data.created).toBe(false);
      expect(raced.data.request.id).toBe('crq_00000000000000000000000000000099');
    }
  });

  it('enforces D08 dispositions, duplicate cycles, changeOrder linking, and §5.3 hasPendingClientRequests', async () => {
    const { prisma } = createFakePrisma();
    const { billing } = createFakeBilling();
    const service = createClientRequestsService({ prisma, billing });

    const reqA = await service.createDirectRequest('org_1', {
      billingCustomerId: 'cus_1',
      subject: 'Request A',
      body: 'Body A',
      engagementId: 'eng_1',
    });
    const reqB = await service.createDirectRequest('org_1', {
      billingCustomerId: 'cus_1',
      subject: 'Request B',
      body: 'Body B',
      engagementId: 'eng_1',
    });
    const reqOtherCus = await service.createDirectRequest('org_1', {
      billingCustomerId: 'cus_2',
      subject: 'Other customer',
      body: 'Body C',
      engagementId: 'eng_other_cus',
    });
    if (reqA.error !== null || reqB.error !== null || reqOtherCus.error !== null) {
      throw new Error('Setup failed');
    }

    expect(await hasPendingClientRequests(prisma, 'ten_1', 'eng_1')).toBe(true);
    expect(await hasPendingClientRequests(prisma, 'ten_2', 'eng_1')).toBe(false);

    // Reject empty actor user ID (D08).
    const noActor = await service.decideDisposition('org_1', reqA.data.id, '   ', {
      disposition: 'in_scope',
    });
    expect(noActor.error).not.toBeNull();
    if (noActor.error !== null) {
      expect(noActor.error.httpStatus).toBe(401);
    }

    // Reject pending -> pending.
    const pendingNoop = await service.decideDisposition('org_1', reqA.data.id, 'usr_1', {
      disposition: 'pending',
    });
    expect(pendingNoop.error).not.toBeNull();
    if (pendingNoop.error !== null) {
      expect(pendingNoop.error.httpStatus).toBe(422);
      expect(pendingNoop.error.code).toBe('projects/customers-invalid-disposition');
    }

    // Reject duplicate without duplicateOfId / self-duplicate / cross-customer duplicate.
    const dupSelf = await service.decideDisposition('org_1', reqA.data.id, 'usr_1', {
      disposition: 'duplicate',
      duplicateOfId: reqA.data.id,
    });
    expect(dupSelf.error).not.toBeNull();
    if (dupSelf.error !== null) {
      expect(dupSelf.error.code).toBe('projects/customers-invalid-disposition');
    }

    const dupOtherCus = await service.decideDisposition('org_1', reqA.data.id, 'usr_1', {
      disposition: 'duplicate',
      duplicateOfId: reqOtherCus.data.id,
    });
    expect(dupOtherCus.error).not.toBeNull();
    if (dupOtherCus.error !== null) {
      expect(dupOtherCus.error.httpStatus).toBe(400);
    }

    // Mark B duplicate of A, then reject A duplicate of B (cycle -> 409).
    const dupB = await service.decideDisposition('org_1', reqB.data.id, 'usr_1', {
      disposition: 'duplicate',
      duplicateOfId: reqA.data.id,
    });
    expect(dupB.error).toBeNull();
    const dupCycle = await service.decideDisposition('org_1', reqA.data.id, 'usr_1', {
      disposition: 'duplicate',
      duplicateOfId: reqB.data.id,
    });
    expect(dupCycle.error).not.toBeNull();
    if (dupCycle.error !== null) {
      expect(dupCycle.error.code).toBe('projects/customers-request-conflict');
    }

    // Reject change order from different customer/engagement.
    const wrongCo = await service.decideDisposition('org_1', reqA.data.id, 'usr_1', {
      disposition: 'change_order',
      changeOrderId: 'cho_other_cus',
    });
    expect(wrongCo.error).not.toBeNull();
    if (wrongCo.error !== null) {
      expect(wrongCo.error.httpStatus).toBe(400);
    }

    // Decide A as change_order linked to cho_1.
    const decideA = await service.decideDisposition('org_1', reqA.data.id, 'usr_1', {
      disposition: 'change_order',
      changeOrderId: 'cho_1',
    });
    expect(decideA.error).toBeNull();
    if (decideA.error !== null) return;
    expect(decideA.data.disposition).toBe('change_order');
    expect(decideA.data.changeOrderId).toBe('cho_1');
    expect(decideA.data.decidedByUserId).toBe('usr_1');
    expect(typeof decideA.data.decidedAt).toBe('number');

    // §5.3 close gate becomes false once both A and B are decided.
    expect(await hasPendingClientRequests(prisma, 'ten_1', 'eng_1')).toBe(false);

    // Explicit human reopen clears decidedByUserId, decidedAt, changeOrderId.
    const reopened = await service.decideDisposition('org_1', reqA.data.id, 'usr_2', {
      disposition: 'pending',
    });
    expect(reopened.error).toBeNull();
    if (reopened.error === null) {
      expect(reopened.data.disposition).toBe('pending');
      expect(reopened.data.decidedByUserId).toBeNull();
      expect(reopened.data.decidedAt).toBeNull();
      expect(reopened.data.changeOrderId).toBeNull();
    }
    expect(await hasPendingClientRequests(prisma, 'ten_1', 'eng_1')).toBe(true);
  });
});

describe('mountClientRequestRoutes (HTTP + D08 actor enforcement)', () => {
  it('enforces module gate, scopes, dual intake, and human-only disposition HTTP boundaries', async () => {
    const { prisma } = createFakePrisma();
    const { billing } = createFakeBilling();
    const fakeCrm = createFakeCrm();
    const { helpers, options } = createFakeCloudHelpers();
    const service = createClientRequestsService({ prisma, billing, crm: fakeCrm.crm });

    let authLocals: Record<string, unknown> | undefined;
    let delegationLocals: unknown;

    const server = await startRouteServer(
      helpers,
      (router) => mountClientRequestRoutes(router, helpers, service),
      (_req, res, next) => {
        if (authLocals !== undefined) {
          res.locals.projectsAuth = authLocals;
        }
        if (delegationLocals !== undefined) {
          res.locals.projectsDelegation = delegationLocals;
        }
        next();
      },
    );

    const base = `${server.origin}/v1/organizations/org_1/x/customers`;

    try {
      // Module disabled -> 403
      options.customersModuleEnabled = false;
      const disabledRes = await fetch(`${base}/requests`);
      expect(disabledRes.status).toBe(403);
      options.customersModuleEnabled = true;

      // Insufficient scope -> 403
      options.denyScope = true;
      const scopeRes = await fetch(`${base}/requests`);
      expect(scopeRes.status).toBe(403);
      options.denyScope = false;

      // Direct create -> 201
      const createRes = await fetch(`${base}/requests`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          billingCustomerId: 'cus_1',
          engagementId: 'eng_1',
          subject: 'Footer copyright year',
          body: 'Update year to 2026.',
          classification: 'content',
        }),
      });
      expect(createRes.status).toBe(201);
      const createdEnvelope = (await createRes.json()) as {
        data: { id: string; disposition: string };
        error: null;
      };
      expect(createdEnvelope.error).toBeNull();
      expect(createdEnvelope.data.id).toMatch(/^crq_/);
      expect(createdEnvelope.data.disposition).toBe('pending');

      // CRM intake -> 201, replay -> 200
      const intake1 = await fetch(`${base}/requests/intake-crm`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          crmRequestId: 'crm_req_1',
          engagementId: 'eng_1',
          classification: 'defect',
        }),
      });
      expect(intake1.status).toBe(201);
      const intake1Envelope = (await intake1.json()) as {
        data: { id: string; subject: string | null };
        error: null;
      };
      expect(intake1Envelope.data.subject).toBeNull();

      const intake2 = await fetch(`${base}/requests/intake-crm`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ crmRequestId: 'crm_req_1' }),
      });
      expect(intake2.status).toBe(200);
      const intake2Envelope = (await intake2.json()) as { data: { id: string }; error: null };
      expect(intake2Envelope.data.id).toBe(intake1Envelope.data.id);

      // List + engagement scoped list
      const engListRes = await fetch(`${base}/engagements/eng_1/requests?classification=defect`);
      expect(engListRes.status).toBe(200);
      const engListEnvelope = (await engListRes.json()) as {
        data: { object: string; data: unknown[]; total_count: number };
        error: null;
      };
      expect(engListEnvelope.data.object).toBe('list');
      expect(engListEnvelope.data.total_count).toBe(1);

      // PATCH rejects disposition tampering (D08) and CRM subject copy (D06)
      const patchTamper = await fetch(`${base}/requests/${createdEnvelope.data.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ disposition: 'in_scope' }),
      });
      expect(patchTamper.status).toBe(400);

      const patchCrmSubject = await fetch(`${base}/requests/${intake1Envelope.data.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ subject: 'Attempt duplicate' }),
      });
      expect(patchCrmSubject.status).toBe(400);

      // D08: Disposition rejects missing userId -> 401
      const noUserDisp = await fetch(`${base}/requests/${createdEnvelope.data.id}/disposition`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ disposition: 'in_scope' }),
      });
      expect(noUserDisp.status).toBe(401);

      // D08: Disposition rejects agent header -> 403
      const agentHeaderDisp = await fetch(`${base}/requests/${createdEnvelope.data.id}/disposition`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-user-id': 'usr_human',
          'x-issue-actor-type': 'agent',
        },
        body: JSON.stringify({ disposition: 'in_scope' }),
      });
      expect(agentHeaderDisp.status).toBe(403);

      // D08: Disposition rejects worker delegation context -> 403
      delegationLocals = { executionId: 'exe_1' };
      authLocals = { organizationId: 'org_1', userId: 'usr_human', role: 'member' };
      const delegationDisp = await fetch(`${base}/requests/${createdEnvelope.data.id}/disposition`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ disposition: 'in_scope' }),
      });
      expect(delegationDisp.status).toBe(403);
      delegationLocals = undefined;

      // D08: Disposition rejects role=worker -> 403
      authLocals = { organizationId: 'org_1', userId: 'usr_worker', role: 'worker' };
      const workerRoleDisp = await fetch(`${base}/requests/${createdEnvelope.data.id}/disposition`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ disposition: 'in_scope' }),
      });
      expect(workerRoleDisp.status).toBe(403);

      // D08: Body cannot spoof decidedByUserId -> 400
      authLocals = { organizationId: 'org_1', userId: 'usr_human_real', role: 'admin' };
      const spoofUserDisp = await fetch(`${base}/requests/${createdEnvelope.data.id}/disposition`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ disposition: 'in_scope', decidedByUserId: 'usr_fake' }),
      });
      expect(spoofUserDisp.status).toBe(400);

      // D08: Spoofed header actor mismatch -> 403
      const spoofHeaderDisp = await fetch(`${base}/requests/${createdEnvelope.data.id}/disposition`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-actor-user-id': 'usr_someone_else',
        },
        body: JSON.stringify({ disposition: 'in_scope' }),
      });
      expect(spoofHeaderDisp.status).toBe(403);

      // Human disposition succeeds -> 200 with decidedByUserId from authenticated human actor
      const validDisp = await fetch(`${base}/requests/${createdEnvelope.data.id}/disposition`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ disposition: 'warranty' }),
      });
      expect(validDisp.status).toBe(200);
      const validDispEnvelope = (await validDisp.json()) as {
        data: { disposition: string; decidedByUserId: string; decidedAt: number };
        error: null;
      };
      expect(validDispEnvelope.data.disposition).toBe('warranty');
      expect(validDispEnvelope.data.decidedByUserId).toBe('usr_human_real');
      expect(typeof validDispEnvelope.data.decidedAt).toBe('number');
    } finally {
      await server.close();
    }
  });

  it('does not call getPrisma() eagerly during service creation or route mounting', () => {
    const previousUrl = process.env.PROJECTS_DATABASE_URL;
    delete process.env.PROJECTS_DATABASE_URL;
    try {
      const { billing } = createFakeBilling();
      const { helpers } = createFakeCloudHelpers();
      const service = createClientRequestsService({ billing });
      const router = helpers.createRouter();
      expect(() => mountClientRequestRoutes(router, helpers, service)).not.toThrow();
    } finally {
      if (previousUrl !== undefined) {
        process.env.PROJECTS_DATABASE_URL = previousUrl;
      }
    }
  });
});
