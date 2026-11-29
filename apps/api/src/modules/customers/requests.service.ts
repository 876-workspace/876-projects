import type { ZodError } from 'zod';
import { getPrisma } from './customers-db.repository.js';
import type { ClientRequest, PrismaClient } from '../../db/generated/prisma/client.js';
import { getError } from './kernel/errors.js';
import type { ListPayload, ServiceResult } from './kernel/result.js';
import { nowUnixSeconds, toDbUnixSeconds } from './kernel/timestamps.js';
import {
  lookupBillingCustomersMap,
  retrieveBillingCustomer,
  verifyBillingContactIfInspectable,
  type CustomersBilling,
  type CustomersBillingCustomer,
} from './billing.js';
import {
  listCrmRequestNotes,
  resolveCrmBillingCustomerId,
  retrieveCrmRequest,
  type CustomersCrm,
  type CustomersCrmNote,
  type CustomersCrmRequest,
} from './crm.js';
import {
  resolveProject,
  resolveProjectsMap,
  resolveTenant,
  type HostProject,
} from './host-reads.js';
import {
  applyClientRequestDisposition,
  createDirectClientRequest,
  findChangeOrderForRequest,
  findClientRequestByCrmRequestId,
  findClientRequestById,
  findEngagementForRequest,
  findOrCreateCrmClientRequest,
  listClientRequests,
  updateClientRequest,
  type UpdateClientRequestRecordData,
} from './requests.repository.js';
import {
  createClientRequestSchema,
  decideClientRequestDispositionSchema,
  intakeCrmRequestSchema,
  listClientRequestsQuerySchema,
  updateClientRequestSchema,
  type CreateClientRequestInput,
  type DecideClientRequestDispositionInput,
  type IntakeCrmRequestInput,
  type ListClientRequestsQueryInput,
  type UpdateClientRequestInput,
} from './requests.schemas.js';
import {
  serializeClientRequest,
  type ClientRequestDetailDto,
  type ClientRequestDto,
  type ClientRequestIntakeResult,
} from './requests.serializers.js';

const MAX_DUPLICATE_CHAIN_DEPTH = 25;

export interface ClientRequestsServiceDeps {
  prisma?: PrismaClient | undefined;
  billing: CustomersBilling;
  crm?: CustomersCrm | undefined;
}

export interface ClientRequestsService {
  listRequests(
    organizationId: string,
    query?: ListClientRequestsQueryInput,
  ): Promise<ServiceResult<ListPayload<ClientRequestDto>>>;
  listEngagementRequests(
    organizationId: string,
    engagementId: string,
    query?: ListClientRequestsQueryInput,
  ): Promise<ServiceResult<ListPayload<ClientRequestDto>>>;
  createDirectRequest(
    organizationId: string,
    input: CreateClientRequestInput,
  ): Promise<ServiceResult<ClientRequestDto>>;
  intakeFromCrm(
    organizationId: string,
    input: IntakeCrmRequestInput,
  ): Promise<ServiceResult<ClientRequestIntakeResult>>;
  getRequest(
    organizationId: string,
    requestId: string,
  ): Promise<ServiceResult<ClientRequestDetailDto>>;
  updateRequest(
    organizationId: string,
    requestId: string,
    input: UpdateClientRequestInput,
  ): Promise<ServiceResult<ClientRequestDto>>;
  decideDisposition(
    organizationId: string,
    requestId: string,
    actorUserId: string,
    input: DecideClientRequestDispositionInput,
  ): Promise<ServiceResult<ClientRequestDto>>;
}

function invalidRequestFromZod(error: ZodError) {
  const firstIssue = error.issues[0];
  const param =
    firstIssue && firstIssue.path.length > 0 ? firstIssue.path.join('.') : undefined;
  return getError('projects/invalid-request', {
    description: firstIssue ? firstIssue.message : 'Invalid request payload.',
    ...(param ? { param } : {}),
  });
}

async function validateEngagementScope(
  prisma: PrismaClient,
  tenantId: string,
  billingCustomerId: string,
  engagementId: string | null | undefined,
): Promise<ServiceResult<void>> {
  if (!engagementId) {
    return { data: undefined, error: null };
  }

  const engagement = await findEngagementForRequest(prisma, tenantId, engagementId);
  if (!engagement) {
    return {
      data: null,
      error: getError('projects/customers-engagement-not-found', {
        param: 'engagementId',
      }),
    };
  }

  if (engagement.billingCustomerId !== billingCustomerId) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'engagementId',
        description: 'Engagement belongs to a different billing customer.',
      }),
    };
  }

  return { data: undefined, error: null };
}

async function validateProjectScope(
  prisma: PrismaClient,
  tenantId: string,
  projectId: string | null | undefined,
): Promise<ServiceResult<HostProject | null>> {
  if (!projectId) {
    return { data: null, error: null };
  }

  const project = await resolveProject(tenantId, projectId, prisma);
  if (!project) {
    return {
      data: null,
      error: getError('projects/customers-project-not-found', {
        param: 'projectId',
      }),
    };
  }

  return { data: project, error: null };
}

async function validateDuplicateTarget(
  prisma: PrismaClient,
  tenantId: string,
  request: ClientRequest,
  duplicateOfId: string,
): Promise<ServiceResult<void>> {
  if (duplicateOfId === request.id) {
    return {
      data: null,
      error: getError('projects/customers-invalid-disposition', {
        param: 'duplicateOfId',
        description: 'A client request cannot be marked as a duplicate of itself.',
      }),
    };
  }

  const target = await findClientRequestById(prisma, tenantId, duplicateOfId);
  if (!target) {
    return {
      data: null,
      error: getError('projects/customers-request-not-found', {
        param: 'duplicateOfId',
      }),
    };
  }

  if (target.billingCustomerId !== request.billingCustomerId) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'duplicateOfId',
        description: 'Duplicate target belongs to a different billing customer.',
      }),
    };
  }

  let cursorId = target.duplicateOfId;
  for (let depth = 0; depth < MAX_DUPLICATE_CHAIN_DEPTH && cursorId; depth += 1) {
    if (cursorId === request.id) {
      return {
        data: null,
        error: getError('projects/customers-request-conflict', {
          param: 'duplicateOfId',
          description: 'Duplicate link would create a cycle.',
        }),
      };
    }
    const ancestor = await findClientRequestById(prisma, tenantId, cursorId);
    cursorId = ancestor ? ancestor.duplicateOfId : null;
  }

  return { data: undefined, error: null };
}

async function validateChangeOrderLink(
  prisma: PrismaClient,
  tenantId: string,
  billingCustomerId: string,
  targetEngagementId: string | null,
  changeOrderId: string | null | undefined,
): Promise<ServiceResult<void>> {
  if (!changeOrderId) {
    return { data: undefined, error: null };
  }

  const changeOrder = await findChangeOrderForRequest(prisma, tenantId, changeOrderId);
  if (!changeOrder) {
    return {
      data: null,
      error: getError('projects/customers-change-order-not-found', {
        param: 'changeOrderId',
      }),
    };
  }

  const coEngagement = await findEngagementForRequest(prisma, tenantId, changeOrder.engagementId);
  if (!coEngagement || coEngagement.billingCustomerId !== billingCustomerId) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'changeOrderId',
        description: 'Change order belongs to a different billing customer.',
      }),
    };
  }

  if (targetEngagementId && changeOrder.engagementId !== targetEngagementId) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'changeOrderId',
        description: 'Change order belongs to a different engagement.',
      }),
    };
  }

  return { data: undefined, error: null };
}

export function createClientRequestsService(
  deps: ClientRequestsServiceDeps,
): ClientRequestsService {
  const db = (): PrismaClient => deps.prisma ?? getPrisma();

  async function enrichMany(
    organizationId: string,
    tenantId: string,
    records: readonly ClientRequest[],
  ): Promise<ServiceResult<ClientRequestDto[]>> {
    if (records.length === 0) {
      return { data: [], error: null };
    }

    const prisma = db();
    const customerIds = Array.from(new Set(records.map((r) => r.billingCustomerId)));
    const projectIds = Array.from(
      new Set(
        records
          .map((r) => r.projectId)
          .filter((id): id is string => typeof id === 'string' && id.length > 0),
      ),
    );

    const [customersResult, projectsMap] = await Promise.all([
      lookupBillingCustomersMap(deps.billing, organizationId, customerIds),
      resolveProjectsMap(tenantId, projectIds, prisma),
    ]);

    if (customersResult.error !== null) {
      return customersResult;
    }

    const dtos = records.map((record) => {
      const customer = customersResult.data.get(record.billingCustomerId) ?? null;
      const project = record.projectId ? (projectsMap.get(record.projectId) ?? null) : null;
      return serializeClientRequest(record, { customer, project });
    });

    return { data: dtos, error: null };
  }

  async function enrichSingle(
    organizationId: string,
    tenantId: string,
    record: ClientRequest,
    overrides?: {
      customer?: CustomersBillingCustomer | null | undefined;
      project?: HostProject | null | undefined;
      crmRequest?: CustomersCrmRequest | null | undefined;
      crmNotes?: CustomersCrmNote[] | undefined;
    },
  ): Promise<ServiceResult<ClientRequestDetailDto>> {
    let customer: CustomersBillingCustomer | null =
      overrides && overrides.customer !== undefined ? overrides.customer : null;
    if (customer === null) {
      const customersResult = await lookupBillingCustomersMap(deps.billing, organizationId, [
        record.billingCustomerId,
      ]);
      if (customersResult.error !== null) {
        return customersResult;
      }
      customer = customersResult.data.get(record.billingCustomerId) ?? null;
    }

    let project: HostProject | null =
      overrides && overrides.project !== undefined ? overrides.project : null;
    if (project === null && record.projectId && (!overrides || overrides.project === undefined)) {
      project = await resolveProject(tenantId, record.projectId, db());
    }

    const crmRequest =
      overrides && overrides.crmRequest !== undefined ? overrides.crmRequest : null;
    const crmNotes = overrides ? overrides.crmNotes : undefined;

    return {
      data: serializeClientRequest(record, {
        customer,
        project,
        crmRequest,
        crmNotes,
      }),
      error: null,
    };
  }

  async function runList(
    organizationId: string,
    rawQuery: ListClientRequestsQueryInput | undefined,
    forcedEngagementId?: string,
  ): Promise<ServiceResult<ListPayload<ClientRequestDto>>> {
    const parsed = listClientRequestsQuerySchema.safeParse(rawQuery ?? {});
    if (!parsed.success) {
      return { data: null, error: invalidRequestFromZod(parsed.error) };
    }

    const prisma = db();
    const tenant = await resolveTenant(organizationId, prisma);
    if (!tenant) {
      return { data: null, error: getError('projects/tenant-not-found') };
    }

    if (forcedEngagementId !== undefined) {
      const engagement = await findEngagementForRequest(prisma, tenant.id, forcedEngagementId);
      if (!engagement) {
        return {
          data: null,
          error: getError('projects/customers-engagement-not-found', {
            param: 'engagementId',
          }),
        };
      }
      if (
        parsed.data.engagementId !== undefined &&
        parsed.data.engagementId !== forcedEngagementId
      ) {
        return {
          data: null,
          error: getError('projects/invalid-request', {
            param: 'engagementId',
            description: 'Query engagementId does not match route engagementId.',
          }),
        };
      }
    }

    const effectiveEngagementId = forcedEngagementId ?? parsed.data.engagementId;
    const { items, totalCount } = await listClientRequests(prisma, {
      tenantId: tenant.id,
      engagementId: effectiveEngagementId,
      billingCustomerId: parsed.data.billingCustomerId,
      disposition: parsed.data.disposition,
      classification: parsed.data.classification,
      limit: parsed.data.limit,
      offset: parsed.data.offset,
    });

    const enriched = await enrichMany(organizationId, tenant.id, items);
    if (enriched.error !== null) {
      return enriched;
    }

    return {
      data: {
        items: enriched.data,
        totalCount,
        hasMore: parsed.data.offset + enriched.data.length < totalCount,
      },
      error: null,
    };
  }

  return {
    async listRequests(organizationId, query) {
      return runList(organizationId, query);
    },

    async listEngagementRequests(organizationId, engagementId, query) {
      return runList(organizationId, query, engagementId);
    },

    async createDirectRequest(organizationId, rawInput) {
      const parsed = createClientRequestSchema.safeParse(rawInput);
      if (!parsed.success) {
        return { data: null, error: invalidRequestFromZod(parsed.error) };
      }

      const prisma = db();
      const tenant = await resolveTenant(organizationId, prisma);
      if (!tenant) {
        return { data: null, error: getError('projects/tenant-not-found') };
      }

      const customerResult = await retrieveBillingCustomer(
        deps.billing,
        organizationId,
        parsed.data.billingCustomerId,
      );
      if (customerResult.error !== null) {
        return customerResult;
      }

      if (parsed.data.requesterContactId) {
        const contactResult = await verifyBillingContactIfInspectable(
          deps.billing,
          organizationId,
          customerResult.data,
          parsed.data.requesterContactId,
        );
        if (contactResult.error !== null) {
          if (contactResult.error.code === 'projects/customers-contact-not-found') {
            return {
              data: null,
              error: getError('projects/customers-contact-not-found', {
                param: 'requesterContactId',
                description: contactResult.error.description ?? contactResult.error.message,
              }),
            };
          }
          return contactResult;
        }
      }

      const engagementCheck = await validateEngagementScope(
        prisma,
        tenant.id,
        customerResult.data.id,
        parsed.data.engagementId,
      );
      if (engagementCheck.error !== null) {
        return engagementCheck;
      }

      const projectCheck = await validateProjectScope(prisma, tenant.id, parsed.data.projectId);
      if (projectCheck.error !== null) {
        return projectCheck;
      }

      const created = await createDirectClientRequest(prisma, {
        tenantId: tenant.id,
        billingCustomerId: customerResult.data.id,
        subject: parsed.data.subject,
        body: parsed.data.body,
        requesterContactId: parsed.data.requesterContactId ?? null,
        engagementId: parsed.data.engagementId ?? null,
        projectId: parsed.data.projectId ?? null,
        classification: parsed.data.classification,
      });

      return enrichSingle(organizationId, tenant.id, created, {
        customer: customerResult.data,
        project: projectCheck.data,
        crmRequest: null,
      });
    },

    async intakeFromCrm(organizationId, rawInput) {
      const parsed = intakeCrmRequestSchema.safeParse(rawInput);
      if (!parsed.success) {
        return { data: null, error: invalidRequestFromZod(parsed.error) };
      }

      const prisma = db();
      const tenant = await resolveTenant(organizationId, prisma);
      if (!tenant) {
        return { data: null, error: getError('projects/tenant-not-found') };
      }

      // If this CRM request was already ingested for this tenant, return idempotently
      // even if CRM is temporarily unavailable (D16).
      const existing = await findClientRequestByCrmRequestId(
        prisma,
        tenant.id,
        parsed.data.crmRequestId,
      );
      if (existing) {
        let bestEffortCrmRequest: CustomersCrmRequest | null = null;
        if (deps.crm) {
          const crmResult = await retrieveCrmRequest(
            deps.crm,
            organizationId,
            existing.crmRequestId ?? parsed.data.crmRequestId,
          );
          if (crmResult.error === null) {
            bestEffortCrmRequest = crmResult.data;
          }
        }
        const enrichedExisting = await enrichSingle(organizationId, tenant.id, existing, {
          crmRequest: bestEffortCrmRequest,
        });
        if (enrichedExisting.error !== null) {
          return enrichedExisting;
        }
        return {
          data: {
            request: enrichedExisting.data,
            created: false,
          },
          error: null,
        };
      }

      const crmRequestResult = await retrieveCrmRequest(
        deps.crm,
        organizationId,
        parsed.data.crmRequestId,
      );
      if (crmRequestResult.error !== null) {
        return crmRequestResult;
      }

      const crmRequest = crmRequestResult.data;

      let billingCustomerId: string;
      if (parsed.data.billingCustomerId) {
        billingCustomerId = parsed.data.billingCustomerId;
      } else {
        const resolvedCustomerId = await resolveCrmBillingCustomerId(
          deps.crm,
          organizationId,
          crmRequest,
        );
        if (resolvedCustomerId.error !== null) {
          return resolvedCustomerId;
        }
        billingCustomerId = resolvedCustomerId.data;
      }

      const customerResult = await retrieveBillingCustomer(
        deps.billing,
        organizationId,
        billingCustomerId,
      );
      if (customerResult.error !== null) {
        return customerResult;
      }

      const engagementCheck = await validateEngagementScope(
        prisma,
        tenant.id,
        customerResult.data.id,
        parsed.data.engagementId,
      );
      if (engagementCheck.error !== null) {
        return engagementCheck;
      }

      const projectCheck = await validateProjectScope(prisma, tenant.id, parsed.data.projectId);
      if (projectCheck.error !== null) {
        return projectCheck;
      }

      const intake = await findOrCreateCrmClientRequest(prisma, {
        tenantId: tenant.id,
        crmRequestId: crmRequest.id,
        billingCustomerId: customerResult.data.id,
        requesterContactId: crmRequest.requesterContactId ?? null,
        engagementId: parsed.data.engagementId ?? null,
        projectId: parsed.data.projectId ?? null,
        classification: parsed.data.classification,
      });

      const enriched = await enrichSingle(organizationId, tenant.id, intake.request, {
        customer: intake.created ? customerResult.data : undefined,
        project: intake.created ? projectCheck.data : undefined,
        crmRequest,
      });
      if (enriched.error !== null) {
        return enriched;
      }

      return {
        data: {
          request: enriched.data,
          created: intake.created,
        },
        error: null,
      };
    },

    async getRequest(organizationId, requestId) {
      const prisma = db();
      const tenant = await resolveTenant(organizationId, prisma);
      if (!tenant) {
        return { data: null, error: getError('projects/tenant-not-found') };
      }

      const existing = await findClientRequestById(prisma, tenant.id, requestId);
      if (!existing) {
        return {
          data: null,
          error: getError('projects/customers-request-not-found', { param: 'requestId' }),
        };
      }

      let crmRequest: CustomersCrmRequest | null = null;
      let crmNotes: CustomersCrmNote[] | undefined;

      if (existing.crmRequestId && deps.crm) {
        const [crmResult, notesResult] = await Promise.all([
          retrieveCrmRequest(deps.crm, organizationId, existing.crmRequestId),
          listCrmRequestNotes(deps.crm, organizationId, existing.crmRequestId),
        ]);
        if (crmResult.error === null) {
          crmRequest = crmResult.data;
        }
        if (notesResult.error === null) {
          crmNotes = notesResult.data;
        }
      }

      return enrichSingle(organizationId, tenant.id, existing, {
        crmRequest,
        crmNotes,
      });
    },

    async updateRequest(organizationId, requestId, rawInput) {
      const parsed = updateClientRequestSchema.safeParse(rawInput);
      if (!parsed.success) {
        return { data: null, error: invalidRequestFromZod(parsed.error) };
      }

      const prisma = db();
      const tenant = await resolveTenant(organizationId, prisma);
      if (!tenant) {
        return { data: null, error: getError('projects/tenant-not-found') };
      }

      const existing = await findClientRequestById(prisma, tenant.id, requestId);
      if (!existing) {
        return {
          data: null,
          error: getError('projects/customers-request-not-found', { param: 'requestId' }),
        };
      }

      // D06: CRM-linked requests must never duplicate CRM subject/body text.
      if (
        existing.crmRequestId !== null &&
        (parsed.data.subject !== undefined || parsed.data.body !== undefined)
      ) {
        return {
          data: null,
          error: getError('projects/invalid-request', {
            param: parsed.data.subject !== undefined ? 'subject' : 'body',
            description: 'Cannot set subject or body on a CRM-linked client request.',
          }),
        };
      }

      if (parsed.data.requesterContactId) {
        const customerResult = await retrieveBillingCustomer(
          deps.billing,
          organizationId,
          existing.billingCustomerId,
        );
        if (customerResult.error !== null) {
          return customerResult;
        }
        const contactResult = await verifyBillingContactIfInspectable(
          deps.billing,
          organizationId,
          customerResult.data,
          parsed.data.requesterContactId,
        );
        if (contactResult.error !== null) {
          if (contactResult.error.code === 'projects/customers-contact-not-found') {
            return {
              data: null,
              error: getError('projects/customers-contact-not-found', {
                param: 'requesterContactId',
                description: contactResult.error.description ?? contactResult.error.message,
              }),
            };
          }
          return contactResult;
        }
      }

      if (
        existing.changeOrderId &&
        parsed.data.engagementId !== undefined &&
        parsed.data.engagementId !== existing.engagementId
      ) {
        return {
          data: null,
          error: getError('projects/customers-request-conflict', {
            param: 'engagementId',
            description: 'Cannot change engagement while request is linked to a change order.',
          }),
        };
      }

      if (parsed.data.engagementId !== undefined && parsed.data.engagementId !== null) {
        const engagementCheck = await validateEngagementScope(
          prisma,
          tenant.id,
          existing.billingCustomerId,
          parsed.data.engagementId,
        );
        if (engagementCheck.error !== null) {
          return engagementCheck;
        }
      }

      let validatedProject: HostProject | null | undefined;
      if (parsed.data.projectId !== undefined) {
        const projectCheck = await validateProjectScope(prisma, tenant.id, parsed.data.projectId);
        if (projectCheck.error !== null) {
          return projectCheck;
        }
        validatedProject = projectCheck.data;
      }

      const updateData: UpdateClientRequestRecordData = {};
      if (parsed.data.subject !== undefined) {
        updateData.subject = parsed.data.subject;
      }
      if (parsed.data.body !== undefined) {
        updateData.body = parsed.data.body;
      }
      if (parsed.data.requesterContactId !== undefined) {
        updateData.requesterContactId = parsed.data.requesterContactId;
      }
      if (parsed.data.engagementId !== undefined) {
        updateData.engagementId = parsed.data.engagementId;
      }
      if (parsed.data.projectId !== undefined) {
        updateData.projectId = parsed.data.projectId;
      }
      if (parsed.data.classification !== undefined) {
        updateData.classification = parsed.data.classification;
      }

      const updated = await updateClientRequest(prisma, tenant.id, existing.id, updateData);

      return enrichSingle(organizationId, tenant.id, updated, {
        ...(validatedProject !== undefined ? { project: validatedProject } : {}),
      });
    },

    async decideDisposition(organizationId, requestId, actorUserId, rawInput) {
      const trimmedActor = actorUserId.trim();
      if (!trimmedActor) {
        return {
          data: null,
          error: getError('projects/unauthorized', {
            description: 'An authenticated human user is required to decide a request disposition.',
          }),
        };
      }

      const parsed = decideClientRequestDispositionSchema.safeParse(rawInput);
      if (!parsed.success) {
        return { data: null, error: invalidRequestFromZod(parsed.error) };
      }

      const prisma = db();
      const tenant = await resolveTenant(organizationId, prisma);
      if (!tenant) {
        return { data: null, error: getError('projects/tenant-not-found') };
      }

      const existing = await findClientRequestById(prisma, tenant.id, requestId);
      if (!existing) {
        return {
          data: null,
          error: getError('projects/customers-request-not-found', { param: 'requestId' }),
        };
      }

      if (parsed.data.disposition === 'pending' && existing.disposition === 'pending') {
        return {
          data: null,
          error: getError('projects/customers-invalid-disposition', {
            param: 'disposition',
            description: 'Client request disposition is already pending.',
          }),
        };
      }

      if (parsed.data.engagementId !== undefined && parsed.data.engagementId !== null) {
        const engagementCheck = await validateEngagementScope(
          prisma,
          tenant.id,
          existing.billingCustomerId,
          parsed.data.engagementId,
        );
        if (engagementCheck.error !== null) {
          return engagementCheck;
        }
      }

      const targetEngagementId =
        parsed.data.engagementId !== undefined ? parsed.data.engagementId : existing.engagementId;

      if (parsed.data.disposition === 'duplicate') {
        if (!parsed.data.duplicateOfId) {
          return {
            data: null,
            error: getError('projects/customers-invalid-disposition', {
              param: 'duplicateOfId',
              description: 'duplicateOfId is required when disposition is duplicate.',
            }),
          };
        }

        const duplicateCheck = await validateDuplicateTarget(
          prisma,
          tenant.id,
          existing,
          parsed.data.duplicateOfId,
        );
        if (duplicateCheck.error !== null) {
          return duplicateCheck;
        }
      }

      const requestedChangeOrderId =
        parsed.data.disposition === 'change_order'
          ? parsed.data.changeOrderId !== undefined
            ? parsed.data.changeOrderId
            : existing.changeOrderId
          : null;

      if (parsed.data.disposition === 'change_order' && requestedChangeOrderId) {
        const changeOrderCheck = await validateChangeOrderLink(
          prisma,
          tenant.id,
          existing.billingCustomerId,
          targetEngagementId,
          requestedChangeOrderId,
        );
        if (changeOrderCheck.error !== null) {
          return changeOrderCheck;
        }
      }

      const nextDecidedByUserId = parsed.data.disposition === 'pending' ? null : trimmedActor;
      const nextDecidedAt =
        parsed.data.disposition === 'pending' ? null : toDbUnixSeconds(nowUnixSeconds());

      const updated = await applyClientRequestDisposition(prisma, tenant.id, existing.id, {
        disposition: parsed.data.disposition,
        duplicateOfId:
          parsed.data.disposition === 'duplicate' ? (parsed.data.duplicateOfId ?? null) : null,
        changeOrderId: requestedChangeOrderId,
        ...(parsed.data.engagementId !== undefined
          ? { engagementId: parsed.data.engagementId }
          : {}),
        decidedByUserId: nextDecidedByUserId,
        decidedAt: nextDecidedAt,
      });

      return enrichSingle(organizationId, tenant.id, updated);
    },
  };
}
