import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { LIST_VIEW_PATHS } from '@876/projects/list-views'

import { prisma } from '../../../db/index.js'
import { filter, listHarness } from './list-harness.js'

const ORG = 'org_customer_lists'
const TENANT = 'ten_customer_lists'
const NOW = Math.floor(Date.now() / 1000)
const DAY = 86_400
const at = { createdAt: NOW, updatedAt: NOW }
const base = { tenantId: TENANT, ...at }

const LISTS = [
  'projects.engagements',
  'projects.client-requests',
  'projects.approvals',
  'projects.agreements',
  'projects.customer-documents',
  'projects.renewals',
] as const

const { people, get, rows, checkViews, signIn } = listHarness(
  'customer_lists',
  () => ({})
)

const has = (field: string, ...value: string[]) =>
  filter({ field, operator: 'has-any', value })

const customer = (id: string, status: string) => ({
  id,
  name: `Customer ${id}`,
  status,
  customerType: 'BUSINESS',
  organizationName: null,
})
const CUSTOMERS = [
  customer('cus_a', 'ACTIVE'),
  customer('cus_b', 'ACTIVE'),
  customer('cus_old', 'ARCHIVED'),
]
type BillingQuery = Record<string, unknown> & { ids?: string[]; limit?: number }
let asked: BillingQuery[] = []
let billingDown = false

/** A billing provider that filters by status and pages, as the real one does. */
const billing = {
  createClient: () => ({
    customers: {
      retrieve: async () => ({ data: null, error: { code: 'not-found' } }),
      list: async (_org: string, query: BillingQuery) => {
        asked.push(query)
        if (billingDown)
          return { data: null, error: { code: 'down', message: 'Down' } }
        const found = CUSTOMERS.filter(
          (row) =>
            (!query.status || row.status === query.status) &&
            (!query.ids || query.ids.includes(row.id))
        )
        const start = query.starting_after
          ? found.findIndex((row) => row.id === query.starting_after) + 1
          : 0
        const page = found.slice(start, start + (query.limit ?? 25))
        return {
          data: {
            object: 'list',
            data: page,
            has_more: start + page.length < found.length,
            total_count: found.length,
            url: '',
          },
          error: null,
        }
      },
    },
  }),
} as never

describe.skipIf(process.env.PROJECTS_PROJECT_DB_TESTS !== '1')(
  'customer lists on views (PostgreSQL)',
  () => {
    async function clean() {
      const where = { tenantId: TENANT }
      await prisma.approval.deleteMany({ where })
      await prisma.documentRegisterEntry.deleteMany({ where })
      await prisma.clientRequest.deleteMany({ where })
      await prisma.agreement.deleteMany({ where })
      await prisma.deliverable.deleteMany({ where })
      await prisma.engagementProject.deleteMany({ where })
      await prisma.engagement.deleteMany({ where })
      await prisma.customerProjectLink.deleteMany({ where })
      await prisma.tenant.deleteMany({ where: { id: TENANT } })
    }

    beforeEach(() => {
      asked = []
      billingDown = false
      signIn({ billing })
    })
    beforeAll(async () => {
      await clean()
      await prisma.tenant.create({
        data: { id: TENANT, organizationId: ORG, ...at },
      })
      await prisma.project.createMany({
        data: ['open', 'secret'].map((id) => ({
          id: `prj_cl_${id}`,
          name: `Project ${id}`,
          key: `C${id.toUpperCase()}`,
          slug: id,
          status: 'active',
          visibility: id === 'secret' ? 'private' : 'organization',
          ...base,
        })),
      })
      await prisma.customerProjectLink.createMany({
        data: ['open', 'secret'].map((id) => ({
          id: `cpl_${id}`,
          tenantId: TENANT,
          projectId: `prj_cl_${id}`,
          billingCustomerId: 'cus_a',
          createdAt: NOW,
        })),
      })
      await prisma.engagement.createMany({
        data: [
          {
            id: 'eng_build',
            number: 1,
            name: 'Build the shop',
            status: 'active',
            billingCustomerId: 'cus_a',
            warrantyEndsAt: NOW + 10 * DAY,
          },
          {
            id: 'eng_done',
            number: 2,
            name: 'Old site',
            status: 'closed',
            billingCustomerId: 'cus_b',
            warrantyEndsAt: NOW + 200 * DAY,
          },
          {
            id: 'eng_off',
            number: 3,
            name: 'Called off',
            status: 'cancelled',
            billingCustomerId: 'cus_b',
            // Not a warranty that can end: the work never happened.
            warrantyEndsAt: NOW + DAY,
          },
        ].map((row) => ({
          type: 'build',
          ownerUserId: people.admin.userId,
          ...base,
          ...row,
        })),
      })
      await prisma.engagementProject.createMany({
        data: ['open', 'secret'].map((id) => ({
          tenantId: TENANT,
          engagementId: 'eng_build',
          projectId: `prj_cl_${id}`,
          createdAt: NOW,
        })),
      })
      await prisma.clientRequest.createMany({
        data: [
          { id: 'req_open', number: 1, projectId: 'prj_cl_open' },
          { id: 'req_none', number: 2, disposition: 'in_scope' },
          {
            id: 'req_secret',
            number: 3,
            projectId: 'prj_cl_secret',
            billingCustomerId: 'cus_b',
            engagementId: 'eng_done',
          },
        ].map((row) => ({
          subject: `Request ${row.number}`,
          classification: 'feature',
          billingCustomerId: 'cus_a',
          ...base,
          ...row,
        })),
      })
      await prisma.deliverable.createMany({
        data: ['open', 'secret'].map((id) => ({
          id: `dlv_${id}`,
          engagementId: 'eng_build',
          projectId: `prj_cl_${id}`,
          name: `Deliverable ${id}`,
          description: '',
          ...base,
        })),
      })
      await prisma.agreement.createMany({
        data: [
          { id: 'agr_past', number: 1, expiresAt: NOW - DAY },
          { id: 'agr_later', number: 2, expiresAt: NOW + 90 * DAY },
          { id: 'agr_draft', number: 3, status: 'draft', expiresAt: NOW + DAY },
        ].map((row) => ({
          type: 'msa',
          title: `Agreement ${row.number}`,
          status: 'executed',
          billingCustomerId: 'cus_a',
          engagementId: 'eng_build',
          ...base,
          ...row,
        })),
      })
      await prisma.approval.createMany({
        data: [
          { subjectType: 'deliverable', subjectId: 'dlv_open' },
          { subjectType: 'deliverable', subjectId: 'dlv_secret' },
          {
            subjectType: 'agreement',
            subjectId: 'agr_later',
            decision: 'conditional',
          },
          {
            subjectType: 'handover',
            subjectId: 'eng_build',
            decision: 'rejected',
          },
        ].map((row, index) => ({
          id: `apr_${row.subjectId}`,
          tenantId: TENANT,
          subjectHash: 'hash',
          kind: 'client',
          requestedByUserId: people.admin.userId,
          requestedAt: NOW - index,
          ...row,
        })),
      })
      await prisma.documentRegisterEntry.createMany({
        data: [
          { subjectType: 'customer', subjectId: 'cus_a' },
          { subjectType: 'project', subjectId: 'prj_cl_open' },
          { subjectType: 'project', subjectId: 'prj_cl_secret' },
          { subjectType: 'deliverable', subjectId: 'dlv_secret' },
        ].map((row) => ({
          id: `doc_${row.subjectId}`,
          docType: 'brief',
          title: `Document of ${row.subjectId}`,
          ...base,
          ...row,
        })),
      })
    })
    afterAll(clean)

    it.each(LISTS)('runs every standard view of %s', async (list) => {
      await checkViews(list)
    })

    it('shows nothing of a private project, in rows, counts or choices', async () => {
      const member = <Key extends (typeof LISTS)[number]>(
        list: Key,
        query = {}
      ) => rows(list, query, 'member')

      const requests = await member('projects.client-requests')
      expect(requests.ids).toEqual(['req_none', 'req_open'])
      const approvals = await member('projects.approvals')
      expect(approvals.ids).not.toContain('apr_dlv_secret')
      expect(approvals.items[0]).toMatchObject({
        subjectName: 'Deliverable open',
        engagement: { key: 'ENG-1' },
      })
      const documents = await member('projects.customer-documents')
      expect(documents.ids.toSorted()).toEqual(['doc_cus_a', 'doc_prj_cl_open'])

      const path = LIST_VIEW_PATHS['projects.client-requests']
      const counts = await get('member', `${path}/counts`, { views: 'system:all' })
      expect(counts.body.data.data).toEqual([{ view: 'system:all', count: 2 }])
      const groups = await get('member', `${path}/counts`, {
        view: 'system:all',
        group: 'customer',
      })
      expect(groups.body.data.data).toEqual([{ value: 'cus_a', count: 2 }])
      const fields = await get('member', `${path}/view-fields`)
      const options = (id: string) =>
        fields.body.data.data.find((field: { id: string }) => field.id === id)
          .options
      expect(options('customer')).toEqual([
        { value: 'cus_a', label: 'Customer cus_a' },
      ])
      // Only the hidden request belongs to this engagement.
      expect(options('engagement')).toEqual([])

      const [build] = (await member('projects.engagements', { q: 'ENG-1' }))
        .items
      expect(build!.projects.map((project) => project.id)).toEqual([
        'prj_cl_open',
      ])
      // Asking for the hidden project by its ID finds nothing either.
      const byProject = { filter: has('project', 'prj_cl_secret') }
      expect((await member('projects.engagements', byProject)).ids).toEqual([])
      expect((await rows('projects.engagements', byProject)).ids).toEqual([
        'eng_build',
      ])
    })

    it('answers another organization with nothing', async () => {
      for (const list of [...LISTS, 'projects.customers'] as const) {
        const response = await get('stranger', LIST_VIEW_PATHS[list], {
          view: 'system:all',
        })
        expect(response.body.data?.data ?? [], list).toEqual([])
      }
    })

    it('reads agreements and warranties as one list in order of their dates', async () => {
      const all = await rows('projects.renewals')
      expect(all.ids).toEqual([
        'agr_past',
        'eng_build',
        'agr_later',
        'eng_done',
      ])
      expect(all.items[0]).toMatchObject({ isExpired: true, dueAt: NOW - DAY })
      const first = await rows('projects.renewals', { limit: '2' })
      expect(first).toMatchObject({ ids: all.ids.slice(0, 2), hasMore: true })
      const next = await rows('projects.renewals', {
        limit: '2',
        starting_after: first.ids[1]!,
      })
      expect(next).toMatchObject({ ids: all.ids.slice(2), hasMore: false })
      const soon = await rows('projects.renewals', { view: 'system:due-soon' })
      expect(soon.ids).toEqual(['agr_past', 'eng_build'])

      const path = LIST_VIEW_PATHS['projects.renewals']
      const groups = await get('admin', `${path}/counts`, {
        view: 'system:all',
        group: 'customer',
      })
      expect(groups.body.data.data).toEqual(
        expect.arrayContaining([
          { value: 'cus_a', count: 3 },
          { value: 'cus_b', count: 1 },
        ])
      )
    })

    it('asks billing for the customers of a view instead of filtering a page', async () => {
      const active = await rows('projects.customers', {
        view: 'system:active',
        limit: '1',
      })
      expect(active).toMatchObject({ ids: ['cus_a'], hasMore: true })
      expect(asked).toEqual([
        expect.objectContaining({ status: 'ACTIVE', limit: 1 }),
      ])
      expect(active.items[0]).toMatchObject({
        projectLinkCount: 2,
        engagementCount: 1,
        activeEngagementCount: 1,
      })
      const seen = await rows('projects.customers', { limit: '1' }, 'member')
      expect(seen.items[0]!.projectLinkCount).toBe(1)

      await checkViews('projects.customers')
      const neither = await rows('projects.customers', {
        view: 'system:active',
        filter: filter({
          field: 'status',
          operator: 'is-any-of',
          value: ['archived'],
        }),
      })
      expect(neither.ids).toEqual([])
    })

    it('keeps the lists of our own records when billing is down', async () => {
      billingDown = true
      const engagements = await rows('projects.engagements')
      expect(engagements.ids).toHaveLength(3)
      expect(engagements.items[0]!.customerName).toBeNull()
      const customers = await get(
        'admin',
        LIST_VIEW_PATHS['projects.customers'],
        { view: 'system:all' }
      )
      expect(customers.body.error.code).toBe('projects/billing-unavailable')
    })
  }
)
