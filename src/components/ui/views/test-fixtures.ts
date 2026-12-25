import { defineResourceViews } from '@876/projects/views'

export const testCustomerViews = defineResourceViews({
  resource: 'billing.customers',
  label: 'Customers',
  defaultView: 'active',
  layouts: ['table'],
  capabilities: {
    filter: true,
    sort: true,
    columns: true,
    grouping: true,
    density: true,
    savedViews: true,
    counts: true,
    export: true,
    customFields: true,
  },
  fields: [
    {
      id: 'name',
      label: 'Customer',
      type: 'text',
      filterable: true,
      group: 'Identity',
    },
    {
      id: 'email',
      label: 'Email',
      type: 'text',
      filterable: true,
      group: 'Contact',
    },
    {
      id: 'phone',
      label: 'Phone',
      type: 'text',
      filterable: true,
      group: 'Contact',
    },
    {
      id: 'kind',
      label: 'Type',
      type: 'enum',
      options: [
        { value: 'business', label: 'Business' },
        { value: 'individual', label: 'Individual' },
      ],
      filterable: true,
      groupable: true,
      group: 'Identity',
    },
    {
      id: 'status',
      label: 'Status',
      type: 'enum',
      options: [
        { value: 'active', label: 'Active' },
        { value: 'archived', label: 'Archived' },
      ],
      filterable: true,
      groupable: true,
      group: 'Identity',
    },
    {
      id: 'outstandingReceivable',
      label: 'Receivables',
      type: 'money',
      filterable: true,
      group: 'Balances',
    },
    {
      id: 'createdAt',
      label: 'Created',
      type: 'date',
      filterable: true,
      group: 'Activity',
    },
  ],
  sortable: ['name', 'email', 'outstandingReceivable', 'createdAt'],
  columns: [
    {
      id: 'name',
      label: 'Customer',
      field: 'name',
      defaultVisible: true,
      hideable: false,
    },
    { id: 'email', label: 'Email', field: 'email', defaultVisible: true },
    { id: 'phone', label: 'Phone', field: 'phone', defaultVisible: true },
    { id: 'kind', label: 'Type', field: 'kind', defaultVisible: false },
    { id: 'status', label: 'Status', field: 'status', defaultVisible: true },
    {
      id: 'outstandingReceivable',
      label: 'Receivables',
      field: 'outstandingReceivable',
      defaultVisible: true,
    },
    {
      id: 'createdAt',
      label: 'Created',
      field: 'createdAt',
      defaultVisible: false,
    },
  ],
  systemViews: [
    {
      id: 'active',
      label: 'Active',
      headingLabel: 'Active Customers',
      section: 'Lifecycle',
      description: 'Active customers.',
      definition: {
        filter: {
          logic: 'and',
          conditions: [
            { field: 'status', operator: 'is-any-of', value: ['active'] },
          ],
        },
        sort: [{ field: 'name', direction: 'asc' }],
      },
    },
    {
      id: 'all',
      label: 'All',
      headingLabel: 'All Customers',
      section: 'Lifecycle',
      description: 'All customers.',
      definition: {
        sort: [{ field: 'name', direction: 'asc' }],
      },
    },
    {
      id: 'archived',
      label: 'Archived',
      headingLabel: 'Archived Customers',
      section: 'Lifecycle',
      description: 'Archived customers.',
      definition: {
        filter: {
          logic: 'and',
          conditions: [
            { field: 'status', operator: 'is-any-of', value: ['archived'] },
          ],
        },
        sort: [{ field: 'name', direction: 'asc' }],
      },
    },
  ],
})
