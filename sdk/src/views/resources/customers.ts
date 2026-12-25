import { defineResourceViews } from '../registry.js'
import {
  choiceField,
  column,
  dateField,
  extraColumn,
  nameColumn,
  relationField,
  sortField,
  textField,
} from './fields.js'
import { isAnyOf, LIST_VIEW_CAPABILITIES, listView } from './standard-view.js'

/**
 * Customers live with the billing provider, which can search them and tell
 * active from archived. It offers no other condition and no order of ours.
 */
export const customerViews = defineResourceViews({
  resource: 'projects.customers',
  label: 'Customers',
  fields: [
    choiceField('Customer', 'status', 'Status', ['active', 'archived'], {
      groupable: false,
      operators: ['is-any-of'],
    }),
  ],
  columns: [
    nameColumn('customer', 'Customer'),
    column('type', 'Type', 144),
    column('contact', 'Primary contact', 240),
    column('status', 'Status', 112, { field: 'status' }),
    column('projects', 'Projects', 104, { align: 'right' }),
    column('engagements', 'Engagements', 136, { align: 'right' }),
    extraColumn('currency', 'Currency', 104),
  ],
  sortable: [],
  layouts: ['table'],
  systemViews: [
    listView('active', 'Active customers', 'Customers you work with now.', [
      isAnyOf('status', 'active'),
    ]),
    listView(
      'archived',
      'Archived customers',
      'Customers that are archived in billing.',
      [isAnyOf('status', 'archived')],
      { placement: 'footer' }
    ),
    listView('all', 'All customers', 'Every customer, archived ones included.'),
  ],
  defaultView: 'active',
  capabilities: { ...LIST_VIEW_CAPABILITIES, sort: false, grouping: false },
})

export const ENGAGEMENT_STATUS_LABELS = {
  inquiry: 'Inquiry',
  discovery: 'Discovery',
  proposed: 'Proposed',
  agreed: 'Agreed',
  active: 'Active',
  delivered: 'Delivered',
  aftercare: 'Aftercare',
  on_hold: 'On hold',
  closed: 'Closed',
  cancelled: 'Canceled',
} as const

/** The customer of a record, from the customers the list's records name. */
const customerField = (group: string) =>
  relationField(group, 'customer', 'Customer', undefined, { groupable: true })
const customerColumn = column('customer', 'Customer', 200, {
  field: 'customer',
})

export const engagementViews = defineResourceViews({
  resource: 'projects.engagements',
  label: 'Engagements',
  fields: [
    textField('Engagement', 'name', 'Name'),
    sortField('Engagement', 'number', 'Number'),
    choiceField('Engagement', 'status', 'Status', ENGAGEMENT_STATUS_LABELS),
    choiceField('Engagement', 'type', 'Type', [
      'build',
      'enhancement',
      'maintenance',
      'consulting',
      'discovery',
      'support',
    ]),
    customerField('Engagement'),
    relationField('Engagement', 'project', 'Project', 'project'),
    relationField('Engagement', 'owner', 'Owner', 'person', {
      groupable: true,
    }),
    dateField('startsAt', 'Starts'),
    dateField('targetEndAt', 'Target end'),
    dateField('warrantyEndsAt', 'Warranty ends'),
    dateField('createdAt', 'Created'),
    dateField('updatedAt', 'Updated'),
  ],
  columns: [
    nameColumn('engagement', 'Engagement', 'name', 300),
    customerColumn,
    column('type', 'Type', 136, { field: 'type' }),
    column('status', 'Status', 128, { field: 'status' }),
    column('owner', 'Owner', 160, { field: 'owner' }),
    column('projects', 'Projects', 200, { field: 'project' }),
    column('targetEnd', 'Target end', 128, { field: 'targetEndAt' }),
    column('warranty', 'Warranty ends', 136, { field: 'warrantyEndsAt' }),
    extraColumn('starts', 'Starts', 128, { field: 'startsAt' }),
    extraColumn('created', 'Created', 128, { field: 'createdAt' }),
    extraColumn('updated', 'Updated', 128, { field: 'updatedAt' }),
  ],
  sortable: ['number', 'name', 'targetEndAt', 'createdAt', 'updatedAt'],
  defaultSort: [{ field: 'number', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    listView(
      'active',
      'Active engagements',
      'Engagements that are not closed or canceled.',
      [
        isAnyOf(
          'status',
          'inquiry',
          'discovery',
          'proposed',
          'agreed',
          'active',
          'delivered',
          'aftercare',
          'on_hold'
        ),
      ]
    ),
    listView(
      'completed',
      'Completed engagements',
      'Engagements that are closed.',
      [isAnyOf('status', 'closed')]
    ),
    listView(
      'all',
      'All engagements',
      'Every engagement, canceled ones included.'
    ),
  ],
  defaultView: 'active',
  capabilities: LIST_VIEW_CAPABILITIES,
})

const DISPOSITIONS = {
  pending: 'Waiting for a decision',
  in_scope: 'In scope',
  warranty: 'Warranty',
  covered_by_agreement: 'Covered by agreement',
  change_order: 'Change order',
  new_engagement: 'New engagement',
  duplicate: 'Duplicate',
  rejected: 'Rejected',
  deferred: 'Deferred',
} as const

export const clientRequestViews = defineResourceViews({
  resource: 'projects.client-requests',
  label: 'Client requests',
  fields: [
    textField('Request', 'subject', 'Subject'),
    sortField('Request', 'number', 'Number'),
    choiceField('Request', 'decision', 'Decision', DISPOSITIONS),
    choiceField('Request', 'type', 'Type', [
      'defect',
      'feature',
      'change',
      'content',
      'support',
      'inquiry',
      'clarification',
    ]),
    customerField('Request'),
    relationField('Request', 'engagement', 'Engagement', undefined, {
      groupable: true,
    }),
    relationField('Request', 'project', 'Project', 'project', {
      groupable: true,
    }),
    relationField('Request', 'decidedBy', 'Decided by', 'person'),
    dateField('createdAt', 'Received'),
    dateField('decidedAt', 'Decided'),
    dateField('updatedAt', 'Updated'),
  ],
  columns: [
    nameColumn('request', 'Request', 'subject', 320),
    customerColumn,
    column('type', 'Type', 128, { field: 'type' }),
    column('decision', 'Decision', 176, { field: 'decision' }),
    column('engagement', 'Engagement', 200, { field: 'engagement' }),
    column('suggestion', 'AI suggestion', 168),
    column('received', 'Received', 128, { field: 'createdAt' }),
    extraColumn('project', 'Project', 168, { field: 'project' }),
    extraColumn('decidedBy', 'Decided by', 160, { field: 'decidedBy' }),
    extraColumn('decided', 'Decided', 128, { field: 'decidedAt' }),
  ],
  sortable: ['number', 'createdAt', 'decidedAt', 'updatedAt'],
  defaultSort: [{ field: 'number', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    listView('open', 'Open requests', 'Requests that wait for a decision.', [
      isAnyOf('decision', 'pending'),
    ]),
    listView('closed', 'Closed requests', 'Requests a person decided on.', [
      { field: 'decision', operator: 'is-none-of', value: ['pending'] },
    ]),
    listView('all', 'All requests', 'Every client request.'),
  ],
  defaultView: 'open',
  capabilities: LIST_VIEW_CAPABILITIES,
})

export const APPROVAL_DECISION_LABELS = {
  pending: 'Waiting',
  approved: 'Approved',
  conditional: 'Approved with conditions',
  rejected: 'Declined',
} as const

export const approvalViews = defineResourceViews({
  resource: 'projects.approvals',
  label: 'Approvals',
  fields: [
    choiceField('Approval', 'decision', 'Decision', APPROVAL_DECISION_LABELS),
    choiceField('Approval', 'subject', 'What it is for', [
      'scope_baseline',
      'change_order',
      'deliverable',
      'handover',
      'agreement',
    ]),
    choiceField('Approval', 'kind', 'Who decides', {
      client: 'Client',
      internal: 'Your organization',
    }),
    choiceField('Approval', 'method', 'Given by', [
      'portal',
      'email',
      'upload',
      'in_person',
    ]),
    relationField('Approval', 'requestedBy', 'Requested by', 'person', {
      groupable: true,
    }),
    dateField('requestedAt', 'Requested'),
    dateField('decidedAt', 'Decided'),
  ],
  columns: [
    nameColumn('approval', 'Approval', undefined, 300),
    column('kind', 'Who decides', 152, { field: 'kind' }),
    column('decision', 'Decision', 192, { field: 'decision' }),
    column('requestedBy', 'Requested by', 160, { field: 'requestedBy' }),
    column('requested', 'Requested', 128, { field: 'requestedAt' }),
    column('decided', 'Decided', 128, { field: 'decidedAt' }),
    extraColumn('method', 'Given by', 120, { field: 'method' }),
    extraColumn('exceptions', 'Conditions', 240),
    extraColumn('hash', 'Content hash', 200),
  ],
  sortable: ['requestedAt', 'decidedAt'],
  defaultSort: [{ field: 'requestedAt', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    listView('waiting', 'Waiting approvals', 'Approvals nobody decided yet.', [
      isAnyOf('decision', 'pending'),
    ]),
    listView(
      'approved',
      'Approved',
      'Approvals that were given, with or without conditions.',
      [isAnyOf('decision', 'approved', 'conditional')]
    ),
    listView('declined', 'Declined', 'Approvals that were declined.', [
      isAnyOf('decision', 'rejected'),
    ]),
    listView('all', 'All approvals', 'Every approval.'),
  ],
  defaultView: 'waiting',
  capabilities: LIST_VIEW_CAPABILITIES,
})

export const agreementViews = defineResourceViews({
  resource: 'projects.agreements',
  label: 'Agreements',
  fields: [
    textField('Agreement', 'title', 'Title'),
    sortField('Agreement', 'number', 'Number'),
    choiceField('Agreement', 'status', 'Status', [
      'draft',
      'internal_review',
      'sent',
      'executed',
      'superseded',
      'expired',
      'terminated',
    ]),
    choiceField('Agreement', 'type', 'Type', {
      msa: 'MSA',
      sow: 'SOW',
      nda: 'NDA',
      dpa: 'DPA',
      amendment: 'Amendment',
      maintenance: 'Maintenance',
      other: 'Other',
    }),
    customerField('Agreement'),
    relationField('Agreement', 'engagement', 'Engagement', undefined, {
      groupable: true,
    }),
    dateField('effectiveAt', 'Effective'),
    dateField('expiresAt', 'Expires'),
    dateField('executedAt', 'Executed'),
    dateField('createdAt', 'Created'),
  ],
  columns: [
    nameColumn('agreement', 'Agreement', 'title', 300),
    column('type', 'Type', 128, { field: 'type' }),
    column('status', 'Status', 144, { field: 'status' }),
    customerColumn,
    column('engagement', 'Engagement', 200, { field: 'engagement' }),
    column('effective', 'Effective', 128, { field: 'effectiveAt' }),
    column('expires', 'Expires', 128, { field: 'expiresAt' }),
    extraColumn('executed', 'Executed', 128, { field: 'executedAt' }),
    extraColumn('created', 'Created', 128, { field: 'createdAt' }),
  ],
  sortable: ['number', 'title', 'effectiveAt', 'expiresAt', 'createdAt'],
  defaultSort: [{ field: 'number', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    listView('all', 'All agreements', 'Every agreement with a customer.'),
  ],
  defaultView: 'all',
  capabilities: LIST_VIEW_CAPABILITIES,
})

export const customerDocumentViews = defineResourceViews({
  resource: 'projects.customer-documents',
  label: 'Documents',
  fields: [
    textField('Document', 'title', 'Title'),
    textField('Document', 'type', 'Type'),
    choiceField('Document', 'status', 'Status', [
      'requested',
      'received',
      'draft',
      'approved',
      'final',
    ]),
    choiceField('Document', 'audience', 'Who may see it', {
      internal: 'Your organization',
      client: 'The client too',
      restricted: 'Restricted',
    }),
    choiceField('Document', 'subject', 'Belongs to', [
      'customer',
      'engagement',
      'project',
      'change_order',
      'agreement',
      'deliverable',
    ]),
    choiceField('Document', 'required', 'Required', {
      yes: 'Required',
      no: 'Optional',
    }),
    dateField('createdAt', 'Added'),
    dateField('updatedAt', 'Updated'),
  ],
  columns: [
    nameColumn('document', 'Document', 'title', 300),
    column('type', 'Type', 144, { field: 'type' }),
    column('status', 'Status', 128, { field: 'status' }),
    column('subject', 'Belongs to', 240, { field: 'subject' }),
    column('audience', 'Who may see it', 160, { field: 'audience' }),
    column('updated', 'Updated', 128, { field: 'updatedAt' }),
    extraColumn('required', 'Required', 112, { field: 'required' }),
    extraColumn('created', 'Added', 128, { field: 'createdAt' }),
  ],
  sortable: ['updatedAt', 'createdAt', 'title'],
  defaultSort: [{ field: 'updatedAt', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    listView('all', 'All documents', 'Every document on the register.'),
  ],
  defaultView: 'all',
  capabilities: LIST_VIEW_CAPABILITIES,
})

/** Agreements that expire and warranties that end. */
export const renewalViews = defineResourceViews({
  resource: 'projects.renewals',
  label: 'Renewals',
  fields: [
    choiceField('Renewal', 'due', 'Due', {
      past: 'Already past',
      soon: 'In the next 30 days',
      later: 'Later',
    }),
    choiceField('Renewal', 'kind', 'What ends', {
      agreement_expiry: 'Agreement',
      warranty_expiry: 'Warranty',
    }),
    customerField('Renewal'),
    dateField('dueAt', 'Ends on'),
  ],
  columns: [
    nameColumn('renewal', 'Renewal', undefined, 320),
    column('kind', 'What ends', 128, { field: 'kind' }),
    customerColumn,
    column('engagement', 'Engagement', 200),
    column('due', 'Ends on', 128, { field: 'dueAt' }),
    column('remaining', 'Time left', 144, { field: 'due' }),
  ],
  sortable: ['dueAt'],
  defaultSort: [{ field: 'dueAt', direction: 'asc' }],
  layouts: ['table'],
  systemViews: [
    listView(
      'all',
      'All renewals',
      'Every executed agreement that expires and every warranty that ends.'
    ),
    listView(
      'due-soon',
      'Due soon',
      'What ends in the next 30 days, or has ended already.',
      [isAnyOf('due', 'past', 'soon')]
    ),
  ],
  defaultView: 'all',
  capabilities: LIST_VIEW_CAPABILITIES,
})
