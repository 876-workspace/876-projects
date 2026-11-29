import type { ClientRequest } from '../../db/generated/prisma/client.js';
import { fromDbUnixSeconds, nullableFromDbUnixSeconds } from './kernel/timestamps.js';
import type { CustomersBillingCustomer } from './billing.js';
import type { CustomersCrmNote, CustomersCrmRequest } from './crm.js';
import {
  serializeCustomerRef,
  serializeProjectSummary,
  type CustomerBillingRefDto,
  type CustomerProjectSummary,
} from './customers.serializers.js';
import type { HostProject } from './host-reads.js';
import {
  CLIENT_REQUEST_CLASSIFICATIONS,
  CLIENT_REQUEST_DISPOSITIONS,
  type ClientRequestClassification,
  type ClientRequestDisposition,
} from './requests.schemas.js';

export interface ClientRequestDto {
  object: 'client_request';
  id: string;
  number: number;
  billingCustomerId: string;
  billingCustomer: CustomerBillingRefDto | null;
  crmRequestId: string | null;
  crmRequest: CustomersCrmRequest | null;
  subject: string | null;
  body: string | null;
  requesterContactId: string | null;
  engagementId: string | null;
  projectId: string | null;
  project: CustomerProjectSummary | null;
  classification: ClientRequestClassification;
  disposition: ClientRequestDisposition;
  duplicateOfId: string | null;
  changeOrderId: string | null;
  aiAssessment: unknown;
  decidedByUserId: string | null;
  decidedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface ClientRequestDetailDto extends ClientRequestDto {
  crmNotes?: CustomersCrmNote[];
}

export interface ClientRequestIntakeResult {
  request: ClientRequestDto;
  created: boolean;
}

export interface SerializeClientRequestExtras {
  customer?: CustomersBillingCustomer | null | undefined;
  project?: HostProject | null | undefined;
  crmRequest?: CustomersCrmRequest | null | undefined;
  crmNotes?: CustomersCrmNote[] | undefined;
}

function toClassification(value: string): ClientRequestClassification {
  if ((CLIENT_REQUEST_CLASSIFICATIONS as readonly string[]).includes(value)) {
    return value as ClientRequestClassification;
  }
  return 'inquiry';
}

function toDisposition(value: string): ClientRequestDisposition {
  if ((CLIENT_REQUEST_DISPOSITIONS as readonly string[]).includes(value)) {
    return value as ClientRequestDisposition;
  }
  return 'pending';
}

export function serializeClientRequest(
  record: ClientRequest,
  extras?: SerializeClientRequestExtras,
): ClientRequestDetailDto {
  const customer = extras && extras.customer ? extras.customer : null;
  const project = extras && extras.project ? extras.project : null;
  const crmRequest = extras && extras.crmRequest ? extras.crmRequest : null;

  const base: ClientRequestDetailDto = {
    object: 'client_request',
    id: record.id,
    number: record.number,
    billingCustomerId: record.billingCustomerId,
    billingCustomer: customer ? serializeCustomerRef(customer) : null,
    crmRequestId: record.crmRequestId,
    crmRequest,
    subject: record.subject,
    body: record.body,
    requesterContactId: record.requesterContactId,
    engagementId: record.engagementId,
    projectId: record.projectId,
    project: project ? serializeProjectSummary(project) : null,
    classification: toClassification(record.classification),
    disposition: toDisposition(record.disposition),
    duplicateOfId: record.duplicateOfId,
    changeOrderId: record.changeOrderId,
    aiAssessment: record.aiAssessment ?? null,
    decidedByUserId: record.decidedByUserId,
    decidedAt: nullableFromDbUnixSeconds(record.decidedAt),
    createdAt: fromDbUnixSeconds(record.createdAt),
    updatedAt: fromDbUnixSeconds(record.updatedAt),
  };

  if (extras && extras.crmNotes !== undefined) {
    base.crmNotes = extras.crmNotes;
  }

  return base;
}
