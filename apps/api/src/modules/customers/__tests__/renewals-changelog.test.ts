import express from 'express'
import { describe, expect, it, vi } from 'vitest'

import type { PrismaClient } from '../../../db/generated/prisma/client.js'
import type { CustomersRouterHelpers } from '../kernel/host.js'
import type { CustomersBilling, CustomersBillingCustomer } from '../billing.js'
import { mountChangelogRoutes } from '../changelog.routes.js'
import { engagementChangelogSchema } from '../changelog.schemas.js'
import { createChangelogService } from '../changelog.service.js'
import { mountRenewalsRoutes } from '../renewals.routes.js'
import { renewalReminderDraftSchema } from '../renewals.schemas.js'
import { createRenewalsService } from '../renewals.service.js'

const DAY = 86_400
const NOW = 1_750_000_000

type Row = Record<string, unknown>

function matchesWhere(row: Row, where: Row | undefined): boolean {
  if (!where) return true
  for (const [key, expected] of Object.entries(where)) {
    if (expected === undefined) continue
    if (
      typeof expected === 'object' &&
      expected !== null &&
      !Array.isArray(expected)
    ) {
      const cond = expected as Record<string, unknown>
      if ('in' in cond && Array.isArray(cond.in)) {
        if (!cond.in.includes(row[key])) return false
        continue
      }
      if ('not' in cond) {
        if (row[key] === cond.not) return false
        continue
      }
    }
    if (row[key] !== expected) return false
  }
  return true
}

function makeFakePrisma() {
  const tenants: Row[] = [
    { id: 'ten_1', organizationId: 'org_1' },
    { id: 'ten_2', organizationId: 'org_2' },
  ]
  const engagements: Row[] = [
    {
      id: 'eng_1',
      tenantId: 'ten_1',
      number: 1,
      billingCustomerId: 'cus_acme',
      billingProjectId: 'bprj_1',
      name: 'Acme Portal Build',
      type: 'build',
      status: 'delivered',
      ownerUserId: 'usr_1',
      primaryContactId: null,
      startsAt: BigInt(NOW - 60 * DAY),
      targetEndAt: BigInt(NOW - 5 * DAY),
      completedAt: BigInt(NOW - 5 * DAY),
      warrantyEndsAt: BigInt(NOW + 12 * DAY),
      coverageNotes: '90-day post-launch defect warranty',
      createdAt: BigInt(NOW - 70 * DAY),
      updatedAt: BigInt(NOW - 5 * DAY),
    },
    {
      id: 'eng_2',
      tenantId: 'ten_1',
      number: 2,
      billingCustomerId: 'cus_beta',
      billingProjectId: 'bprj_2',
      name: 'Beta Aftercare',
      type: 'maintenance',
      status: 'aftercare',
      ownerUserId: 'usr_1',
      primaryContactId: 'cnt_beta_alt',
      startsAt: BigInt(NOW - 120 * DAY),
      targetEndAt: BigInt(NOW - 40 * DAY),
      completedAt: BigInt(NOW - 40 * DAY),
      warrantyEndsAt: BigInt(NOW - 4 * DAY), // expired 4 days ago
      coverageNotes: 'Internal ops note: handle carefully',
      createdAt: BigInt(NOW - 130 * DAY),
      updatedAt: BigInt(NOW - 4 * DAY),
    },
    {
      id: 'eng_3',
      tenantId: 'ten_1',
      number: 3,
      billingCustomerId: 'cus_acme',
      billingProjectId: 'bprj_3',
      name: 'Acme Closed Project',
      type: 'build',
      status: 'closed',
      ownerUserId: 'usr_1',
      primaryContactId: null,
      startsAt: BigInt(NOW - 200 * DAY),
      targetEndAt: BigInt(NOW - 100 * DAY),
      completedAt: BigInt(NOW - 100 * DAY),
      warrantyEndsAt: BigInt(NOW + 45 * DAY), // out of default 30-day window
      coverageNotes: null,
      createdAt: BigInt(NOW - 210 * DAY),
      updatedAt: BigInt(NOW - 90 * DAY),
    },
    {
      id: 'eng_4_inquiry',
      tenantId: 'ten_1',
      number: 4,
      billingCustomerId: 'cus_acme',
      billingProjectId: null,
      name: 'Inquiry Only',
      type: 'discovery',
      status: 'inquiry', // excluded from warranty reminders
      ownerUserId: 'usr_1',
      primaryContactId: null,
      startsAt: null,
      targetEndAt: null,
      completedAt: null,
      warrantyEndsAt: BigInt(NOW + 5 * DAY),
      coverageNotes: null,
      createdAt: BigInt(NOW - 10 * DAY),
      updatedAt: BigInt(NOW - 10 * DAY),
    },
    {
      id: 'eng_5_cancelled',
      tenantId: 'ten_1',
      number: 5,
      billingCustomerId: 'cus_acme',
      billingProjectId: null,
      name: 'Cancelled Engagement',
      type: 'build',
      status: 'cancelled', // excluded from warranty reminders
      ownerUserId: 'usr_1',
      primaryContactId: null,
      startsAt: null,
      targetEndAt: null,
      completedAt: null,
      warrantyEndsAt: BigInt(NOW + 2 * DAY),
      coverageNotes: null,
      createdAt: BigInt(NOW - 10 * DAY),
      updatedAt: BigInt(NOW - 10 * DAY),
    },
    {
      id: 'eng_other_tenant',
      tenantId: 'ten_2',
      number: 1,
      billingCustomerId: 'cus_other',
      billingProjectId: 'bprj_other',
      name: 'Other Tenant Engagement',
      type: 'build',
      status: 'active',
      ownerUserId: 'usr_2',
      primaryContactId: null,
      startsAt: BigInt(NOW - 20 * DAY),
      targetEndAt: BigInt(NOW + 20 * DAY),
      completedAt: null,
      warrantyEndsAt: BigInt(NOW + 3 * DAY),
      coverageNotes: null,
      createdAt: BigInt(NOW - 20 * DAY),
      updatedAt: BigInt(NOW - 20 * DAY),
    },
  ]

  const agreements: Row[] = [
    {
      id: 'agr_1',
      tenantId: 'ten_1',
      number: 1,
      billingCustomerId: 'cus_acme',
      engagementId: 'eng_1',
      parentAgreementId: null,
      type: 'sow',
      title: 'Portal Build SOW',
      status: 'executed',
      effectiveAt: BigInt(NOW - 90 * DAY),
      expiresAt: BigInt(NOW + 7 * DAY),
      draftDocId: 'doc_secret_draft',
      executedFileId: 'fil_1',
      executedHash: 'hash_1',
      executedAt: BigInt(NOW - 89 * DAY),
      createdAt: BigInt(NOW - 95 * DAY),
      updatedAt: BigInt(NOW - 89 * DAY),
    },
    {
      id: 'agr_2_standalone_expired',
      tenantId: 'ten_1',
      number: 2,
      billingCustomerId: 'cus_missing', // missing from billing
      engagementId: null,
      parentAgreementId: null,
      type: 'msa',
      title: 'Master Services Agreement',
      status: 'executed',
      effectiveAt: BigInt(NOW - 365 * DAY),
      expiresAt: BigInt(NOW - 2 * DAY), // expired 2 days ago
      draftDocId: null,
      executedFileId: 'fil_2',
      executedHash: 'hash_2',
      executedAt: BigInt(NOW - 365 * DAY),
      createdAt: BigInt(NOW - 370 * DAY),
      updatedAt: BigInt(NOW - 365 * DAY),
    },
    {
      id: 'agr_3_exact_boundary',
      tenantId: 'ten_1',
      number: 3,
      billingCustomerId: 'cus_acme',
      engagementId: null,
      parentAgreementId: null,
      type: 'nda',
      title: 'Boundary NDA',
      status: 'executed',
      effectiveAt: BigInt(NOW - 10 * DAY),
      expiresAt: BigInt(NOW + 30 * DAY), // exact 30-day boundary
      draftDocId: null,
      executedFileId: 'fil_3',
      executedHash: 'hash_3',
      executedAt: BigInt(NOW - 10 * DAY),
      createdAt: BigInt(NOW - 10 * DAY),
      updatedAt: BigInt(NOW - 10 * DAY),
    },
    {
      id: 'agr_4_out_of_window',
      tenantId: 'ten_1',
      number: 4,
      billingCustomerId: 'cus_acme',
      engagementId: 'eng_1',
      parentAgreementId: null,
      type: 'maintenance',
      title: 'Annual Maintenance',
      status: 'executed',
      effectiveAt: BigInt(NOW - 10 * DAY),
      expiresAt: BigInt(NOW + 90 * DAY), // outside default 30d window
      draftDocId: null,
      executedFileId: 'fil_4',
      executedHash: 'hash_4',
      executedAt: BigInt(NOW - 10 * DAY),
      createdAt: BigInt(NOW - 10 * DAY),
      updatedAt: BigInt(NOW - 10 * DAY),
    },
    {
      id: 'agr_5_draft',
      tenantId: 'ten_1',
      number: 5,
      billingCustomerId: 'cus_acme',
      engagementId: 'eng_1',
      parentAgreementId: null,
      type: 'sow',
      title: 'Unexecuted Draft SOW',
      status: 'draft', // must be excluded
      effectiveAt: null,
      expiresAt: BigInt(NOW + 3 * DAY),
      draftDocId: null,
      executedFileId: null,
      executedHash: null,
      executedAt: null,
      createdAt: BigInt(NOW - 5 * DAY),
      updatedAt: BigInt(NOW - 5 * DAY),
    },
    {
      id: 'agr_6_terminated',
      tenantId: 'ten_1',
      number: 6,
      billingCustomerId: 'cus_acme',
      engagementId: 'eng_1',
      parentAgreementId: null,
      type: 'sow',
      title: 'Terminated SOW',
      status: 'terminated', // must be excluded
      effectiveAt: BigInt(NOW - 50 * DAY),
      expiresAt: BigInt(NOW + 3 * DAY),
      draftDocId: null,
      executedFileId: 'fil_6',
      executedHash: 'hash_6',
      executedAt: BigInt(NOW - 50 * DAY),
      createdAt: BigInt(NOW - 50 * DAY),
      updatedAt: BigInt(NOW - 20 * DAY),
    },
    {
      id: 'agr_other_tenant',
      tenantId: 'ten_2',
      number: 1,
      billingCustomerId: 'cus_other',
      engagementId: 'eng_other_tenant',
      parentAgreementId: null,
      type: 'msa',
      title: 'Other Tenant MSA',
      status: 'executed',
      effectiveAt: BigInt(NOW - 50 * DAY),
      expiresAt: BigInt(NOW + 4 * DAY),
      draftDocId: null,
      executedFileId: 'fil_other',
      executedHash: 'hash_other',
      executedAt: BigInt(NOW - 50 * DAY),
      createdAt: BigInt(NOW - 50 * DAY),
      updatedAt: BigInt(NOW - 50 * DAY),
    },
  ]

  const goals: Row[] = [
    {
      id: 'goal_1',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      key: 'G-1',
      name: 'Public Launch Milestone',
      summary: 'Launch site',
      description: 'Internal goal description',
      status: 'completed',
      ownerUserId: 'usr_1',
      startDate: null,
      targetDate: null,
      completedAt: BigInt(NOW - 5 * DAY),
      position: 0,
      clientVisible: true,
      deletedAt: null,
    },
    {
      id: 'goal_deleted',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      key: 'G-2',
      name: 'Deleted Goal',
      summary: null,
      description: null,
      status: 'active',
      ownerUserId: null,
      startDate: null,
      targetDate: null,
      completedAt: null,
      position: 1,
      clientVisible: false,
      deletedAt: BigInt(NOW - 2 * DAY),
    },
  ]

  const releases: Row[] = [
    {
      id: 'rel_1',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      name: 'v1.0.0 Launch',
      description: 'Initial production rollout',
      status: 'released',
      startDate: BigInt(NOW - 20 * DAY),
      releaseDate: BigInt(NOW - 6 * DAY),
      releasedAt: BigInt(NOW - 5 * DAY),
    },
    {
      id: 'rel_2',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      name: 'v1.1.0 Checkout Patch',
      description: null,
      status: 'released',
      startDate: null,
      releaseDate: BigInt(NOW - 2 * DAY),
      releasedAt: BigInt(NOW - 2 * DAY),
    },
    {
      id: 'rel_other',
      tenantId: 'ten_2',
      projectId: 'prj_other',
      name: 'Other Tenant Release',
      description: 'Should never leak',
      status: 'released',
      startDate: null,
      releaseDate: null,
      releasedAt: BigInt(NOW - 1 * DAY),
    },
  ]

  const issues: Row[] = [
    {
      id: 'iss_2',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      number: 12,
      identifier: 'PORTAL-12',
      title: 'Fix mobile nav menu',
      description: 'Internal debug details token=secret_should_not_appear',
      summary: null,
      status: 'done',
      typeKey: 'bug',
      workItemTypeId: null,
      goalId: 'goal_1',
      releaseId: 'rel_1',
      archivedAt: null,
      deletedAt: null,
      createdAt: BigInt(NOW - 10 * DAY),
    },
    {
      id: 'iss_1',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      number: 5,
      identifier: 'PORTAL-5',
      title: 'Build hero section',
      description: null,
      summary: null,
      status: 'done',
      typeKey: 'feature',
      workItemTypeId: null,
      goalId: 'goal_1',
      releaseId: 'rel_1',
      archivedAt: null,
      deletedAt: null,
      createdAt: BigInt(NOW - 15 * DAY),
    },
    {
      id: 'iss_deleted',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      number: 99,
      identifier: 'PORTAL-99',
      title: 'Deleted secret issue',
      description: null,
      summary: null,
      status: 'cancelled',
      typeKey: 'task',
      workItemTypeId: null,
      goalId: null,
      releaseId: 'rel_1',
      archivedAt: null,
      deletedAt: BigInt(NOW - 1 * DAY),
      createdAt: BigInt(NOW - 8 * DAY),
    },
  ]

  const approvals: Row[] = [
    {
      id: 'apr_1',
      tenantId: 'ten_1',
      subjectType: 'deliverable',
      subjectId: 'dlv_older',
      subjectHash: 'h1',
      objectIdentity: null,
      kind: 'client',
      decision: 'approved',
      exceptions: null,
      approverUserId: null,
      approverContactId: 'cnt_acme',
      method: 'portal',
      evidenceFileId: null,
      requestedByUserId: 'usr_1',
      requestedAt: BigInt(NOW - 6 * DAY),
      decidedAt: BigInt(NOW - 5 * DAY),
    },
    {
      id: 'apr_2',
      tenantId: 'ten_1',
      subjectType: 'deliverable',
      subjectId: 'dlv_newer',
      subjectHash: 'h2',
      objectIdentity: null,
      kind: 'client',
      decision: 'conditional',
      exceptions: 'Follow-up accessibility check on footer contrast',
      approverUserId: 'usr_1',
      approverContactId: null,
      method: 'upload',
      evidenceFileId: 'fil_ev_2',
      requestedByUserId: 'usr_1',
      requestedAt: BigInt(NOW - 3 * DAY),
      decidedAt: BigInt(NOW - 2 * DAY),
    },
    {
      id: 'apr_tie_a',
      tenantId: 'ten_1',
      subjectType: 'deliverable',
      subjectId: 'dlv_tie_b',
      subjectHash: 'h3',
      objectIdentity: null,
      kind: 'internal',
      decision: 'approved',
      exceptions: null,
      approverUserId: 'usr_1',
      approverContactId: null,
      method: 'upload',
      evidenceFileId: 'fil_ev_3',
      requestedByUserId: 'usr_1',
      requestedAt: BigInt(NOW - 4 * DAY),
      decidedAt: BigInt(NOW - 3 * DAY),
    },
    {
      id: 'apr_tie_b',
      tenantId: 'ten_1',
      subjectType: 'deliverable',
      subjectId: 'dlv_tie_a',
      subjectHash: 'h4',
      objectIdentity: null,
      kind: 'internal',
      decision: 'approved',
      exceptions: null,
      approverUserId: 'usr_1',
      approverContactId: null,
      method: 'upload',
      evidenceFileId: 'fil_ev_4',
      requestedByUserId: 'usr_1',
      requestedAt: BigInt(NOW - 4 * DAY),
      decidedAt: BigInt(NOW - 3 * DAY),
    },
  ]

  const deliverables: Row[] = [
    {
      id: 'dlv_older',
      tenantId: 'ten_1',
      engagementId: 'eng_1',
      projectId: 'prj_1',
      goalId: 'goal_1',
      releaseId: 'rel_1',
      name: 'Marketing Website',
      description: 'Public marketing pages and responsive navigation.',
      status: 'accepted',
      targetAt: BigInt(NOW - 5 * DAY),
      acceptanceApprovalId: 'apr_1',
      previewUrl: 'https://preview.acme.test/v1',
      createdAt: BigInt(NOW - 25 * DAY),
      updatedAt: BigInt(NOW - 5 * DAY),
    },
    {
      id: 'dlv_newer',
      tenantId: 'ten_1',
      engagementId: 'eng_1',
      projectId: 'prj_1',
      goalId: null,
      releaseId: 'rel_2',
      name: 'Checkout Flow',
      description: 'Multi-step client checkout flow.',
      status: 'accepted',
      targetAt: BigInt(NOW - 2 * DAY),
      acceptanceApprovalId: 'apr_2',
      previewUrl: null,
      createdAt: BigInt(NOW - 15 * DAY),
      updatedAt: BigInt(NOW - 2 * DAY),
    },
    {
      id: 'dlv_tie_b',
      tenantId: 'ten_1',
      engagementId: 'eng_1',
      projectId: 'prj_1',
      goalId: 'goal_deleted',
      releaseId: null,
      name: 'Tie Deliverable B',
      description: 'Accepted at same timestamp as A.',
      status: 'accepted',
      targetAt: null,
      acceptanceApprovalId: 'apr_tie_a',
      previewUrl: null,
      createdAt: BigInt(NOW - 12 * DAY),
      updatedAt: BigInt(NOW - 3 * DAY),
    },
    {
      id: 'dlv_tie_a',
      tenantId: 'ten_1',
      engagementId: 'eng_1',
      projectId: 'prj_1',
      goalId: null,
      releaseId: null,
      name: 'Tie Deliverable A',
      description: 'Accepted at same timestamp as B.',
      status: 'accepted',
      targetAt: null,
      acceptanceApprovalId: 'apr_tie_b',
      previewUrl: null,
      createdAt: BigInt(NOW - 12 * DAY),
      updatedAt: BigInt(NOW - 3 * DAY),
    },
    {
      id: 'dlv_ready',
      tenantId: 'ten_1',
      engagementId: 'eng_1',
      projectId: 'prj_1',
      goalId: 'goal_1',
      releaseId: 'rel_1',
      name: 'Pending Review Item',
      description: 'Must NOT appear in client changelog.',
      status: 'ready_for_review',
      targetAt: null,
      acceptanceApprovalId: null,
      previewUrl: null,
      createdAt: BigInt(NOW - 1 * DAY),
      updatedAt: BigInt(NOW - 1 * DAY),
    },
    {
      id: 'dlv_planned',
      tenantId: 'ten_1',
      engagementId: 'eng_1',
      projectId: 'prj_1',
      goalId: null,
      releaseId: null,
      name: 'Planned Item',
      description: 'Must NOT appear in client changelog.',
      status: 'planned',
      targetAt: null,
      acceptanceApprovalId: null,
      previewUrl: null,
      createdAt: BigInt(NOW - 1 * DAY),
      updatedAt: BigInt(NOW - 1 * DAY),
    },
    {
      id: 'dlv_rejected',
      tenantId: 'ten_1',
      engagementId: 'eng_1',
      projectId: 'prj_1',
      goalId: null,
      releaseId: null,
      name: 'Rejected Item',
      description: 'Must NOT appear in client changelog.',
      status: 'rejected',
      targetAt: null,
      acceptanceApprovalId: null,
      previewUrl: null,
      createdAt: BigInt(NOW - 1 * DAY),
      updatedAt: BigInt(NOW - 1 * DAY),
    },
    {
      id: 'dlv_other_engagement',
      tenantId: 'ten_1',
      engagementId: 'eng_2',
      projectId: 'prj_1',
      goalId: null,
      releaseId: null,
      name: 'Other Engagement Deliverable',
      description: 'Belongs to eng_2.',
      status: 'accepted',
      targetAt: null,
      acceptanceApprovalId: null,
      previewUrl: null,
      createdAt: BigInt(NOW - 1 * DAY),
      updatedAt: BigInt(NOW - 1 * DAY),
    },
    {
      id: 'dlv_other_tenant',
      tenantId: 'ten_2',
      engagementId: 'eng_other_tenant',
      projectId: 'prj_other',
      goalId: null,
      releaseId: 'rel_other',
      name: 'Other Tenant Deliverable',
      description: 'Must never leak across tenants.',
      status: 'accepted',
      targetAt: null,
      acceptanceApprovalId: null,
      previewUrl: null,
      createdAt: BigInt(NOW - 1 * DAY),
      updatedAt: BigInt(NOW - 1 * DAY),
    },
  ]

  // Secret / restricted records seeded to prove zero leakage
  const documentRegisterEntry = {
    findMany: vi.fn(async () => [
      {
        id: 'dre_secret',
        tenantId: 'ten_1',
        subjectType: 'engagement',
        subjectId: 'eng_1',
        docType: 'credential',
        title: 'Production DB root credential',
        vaultPointer: 'vault://prod/root-db-password',
        audience: 'restricted',
        status: 'final',
      },
    ]),
  }

  const clientRequest = {
    findMany: vi.fn(async () => [
      {
        id: 'req_secret',
        tenantId: 'ten_1',
        engagementId: 'eng_1',
        subject: 'INTERNAL-ONLY-NOTE: secret_internal_escalation',
        body: 'Internal discussion never for client changelog',
      },
    ]),
  }

  const updateManyGuard = vi.fn(async () => ({ count: 0 }))
  const updateGuard = vi.fn(async () => ({}))
  const createGuard = vi.fn(async () => ({}))

  const prisma = {
    tenant: {
      findUnique: vi.fn(
        async ({ where }: { where: { organizationId: string } }) =>
          tenants.find((t) => t.organizationId === where.organizationId) ?? null
      ),
    },
    project: {
      findFirst: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
    },
    engagement: {
      findFirst: vi.fn(async ({ where }: { where: Row }) =>
        engagements.find((row) => matchesWhere(row, where)) ?? null
      ),
      findMany: vi.fn(async ({ where }: { where?: Row }) =>
        engagements.filter((row) => matchesWhere(row, where))
      ),
      update: updateGuard,
      updateMany: updateManyGuard,
      create: createGuard,
    },
    agreement: {
      findFirst: vi.fn(async ({ where }: { where: Row }) =>
        agreements.find((row) => matchesWhere(row, where)) ?? null
      ),
      findMany: vi.fn(async ({ where }: { where?: Row }) =>
        agreements.filter((row) => matchesWhere(row, where))
      ),
      update: updateGuard,
      updateMany: updateManyGuard,
      create: createGuard,
    },
    deliverable: {
      findMany: vi.fn(async ({ where }: { where?: Row }) =>
        deliverables.filter((row) => matchesWhere(row, where))
      ),
      updateMany: updateManyGuard,
    },
    approval: {
      findMany: vi.fn(async ({ where }: { where?: Row }) =>
        approvals.filter((row) => matchesWhere(row, where))
      ),
    },
    goal: {
      findMany: vi.fn(async ({ where }: { where?: Row }) =>
        goals.filter((row) => matchesWhere(row, where))
      ),
    },
    release: {
      findMany: vi.fn(async ({ where }: { where?: Row }) =>
        releases.filter((row) => matchesWhere(row, where))
      ),
    },
    issue: {
      findMany: vi.fn(async ({ where }: { where?: Row }) =>
        issues
          .filter((row) => matchesWhere(row, where))
          .sort((a, b) => Number(a.number) - Number(b.number))
      ),
    },
    documentRegisterEntry,
    clientRequest,
  } as unknown as PrismaClient

  return {
    prisma,
    documentRegisterEntry,
    clientRequest,
    updateManyGuard,
    updateGuard,
    createGuard,
    rows: {
      engagements,
      agreements,
      deliverables,
      approvals,
      goals,
      releases,
      issues,
    },
  }
}

function makeFakeBilling() {
  const customers: CustomersBillingCustomer[] = [
    {
      object: 'customer',
      id: 'cus_acme',
      customerType: 'CORE_ORGANIZATION',
      customerKind: 'BUSINESS',
      organizationId: 'org_acme',
      userId: null,
      externalReference: null,
      name: 'Acme Corporation',
      organizationName: 'Acme Corporation',
      email: 'billing@acme.test',
      phone: null,
      workPhone: null,
      defaultCurrency: 'USD',
      status: 'ACTIVE',
      primaryContact: {
        object: 'contact',
        id: 'cnt_acme',
        userId: null,
        salutation: null,
        firstName: 'Ada',
        lastName: 'Lovelace',
        email: 'ada@acme.test',
        workPhone: null,
        mobilePhone: null,
        isPrimary: true,
      },
    },
    {
      object: 'customer',
      id: 'cus_beta',
      customerType: 'CORE_ORGANIZATION',
      customerKind: 'BUSINESS',
      organizationId: 'org_beta',
      userId: null,
      externalReference: null,
      name: 'Beta Industries',
      organizationName: 'Beta Industries',
      email: 'ap@beta.test',
      phone: null,
      workPhone: null,
      defaultCurrency: 'USD',
      status: 'ACTIVE',
      primaryContact: {
        object: 'contact',
        id: 'cnt_beta_primary',
        userId: null,
        salutation: null,
        firstName: 'Alan',
        lastName: 'Turing',
        email: 'alan@beta.test',
        workPhone: null,
        mobilePhone: null,
        isPrimary: true,
      },
    },
  ]

  const quoteCreateSpy = vi.fn(async () => ({
    data: { object: 'quote' as const, id: 'qt_1' },
    error: null,
  }))
  const quoteSendSpy = vi.fn(async () => ({
    data: { object: 'quote' as const, id: 'qt_1' },
    error: null,
  }))
  const projectCreateSpy = vi.fn(async () => ({
    data: null,
    error: { code: 'not_allowed', message: 'no writes' },
  }))

  const billing: CustomersBilling = {
    createClient() {
      return {
        customers: {
          async list(_organizationId, params = {}) {
            const idSet = params.ids ? new Set(params.ids) : null
            const filtered = idSet
              ? customers.filter((c) => idSet.has(c.id))
              : customers
            return {
              data: {
                object: 'list',
                data: filtered,
                has_more: false,
                total_count: filtered.length,
                url: '/v1/customers',
              },
              error: null,
            }
          },
          async retrieve(_organizationId, customerId) {
            const found = customers.find((c) => c.id === customerId)
            return found
              ? { data: found, error: null }
              : {
                  data: null,
                  error: { code: 'customer_not_found', message: 'Not found' },
                }
          },
          contacts: {
            async list(_organizationId, customerId) {
              if (customerId === 'cus_beta') {
                return {
                  data: {
                    data: [
                      customers[1]!.primaryContact!,
                      {
                        object: 'contact',
                        id: 'cnt_beta_alt',
                        userId: null,
                        salutation: null,
                        firstName: 'Grace',
                        lastName: 'Hopper',
                        email: 'grace@beta.test',
                        workPhone: null,
                        mobilePhone: null,
                        isPrimary: false,
                      },
                    ],
                  },
                  error: null,
                }
              }
              return { data: { data: [] }, error: null }
            },
          },
        },
        billingProjects: {
          retrieve: async () => ({
            data: null,
            error: { code: 'not_found', message: 'not found' },
          }),
          create: projectCreateSpy,
        },
        quotes: {
          list: async () => ({
            data: {
              object: 'list',
              data: [],
              has_more: false,
              total_count: 0,
              url: '/v1/quotes',
            },
            error: null,
          }),
          retrieve: async () => ({
            data: null,
            error: { code: 'not_found', message: 'not found' },
          }),
          create: quoteCreateSpy,
          send: quoteSendSpy,
        },
      }
    },
  }

  return { billing, quoteCreateSpy, quoteSendSpy, projectCreateSpy }
}

function createHttpHarness(options?: {
  gate?: (...modules: string[]) => express.RequestHandler
  authorizeScope?: CustomersRouterHelpers['authorizeProjectsScope']
  role?: string
}) {
  const db = makeFakePrisma()
  const b = makeFakeBilling()

  const helpers: CustomersRouterHelpers = {
    requireInternalKey: (_req, _res, next) => next(),
    authorizeProjectsScope:
      options?.authorizeScope ?? (async () => ({ ok: true as const })),
    createRouter: () => express.Router({ mergeParams: true }),
    requireModules:
      options?.gate ?? (() => (_req, _res, next) => next()),
  }

  const router = helpers.createRouter()
  mountRenewalsRoutes(
    router,
    helpers,
    createRenewalsService({
      prisma: db.prisma,
      billing: b.billing,
      now: () => NOW,
    })
  )
  mountChangelogRoutes(
    router,
    helpers,
    createChangelogService({
      prisma: db.prisma,
      now: () => NOW,
    })
  )

  const app = express()
  app.use((_req, res, next) => {
    res.locals.session = {
      userId: 'user_1',
      ...(options?.role ? { role: options.role } : {}),
    }
    next()
  })
  app.use('/v1/organizations/:organizationId/x/customers', router)

  return { app, ...db, ...b }
}

async function withHttp<T>(
  app: express.Express,
  fn: (
    request: (
      path: string,
      method?: string
    ) => Promise<{
      status: number
      body: {
        data: Record<string, unknown> | null
        error: { code: string; param?: string } | null
      }
    }>
  ) => Promise<T>
): Promise<T> {
  const server = app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind test HTTP port')
  }
  const request = async (path: string, method = 'GET') => {
    const response = await fetch(
      `http://127.0.0.1:${address.port}${path}`,
      { method }
    )
    return {
      status: response.status,
      body: (await response.json()) as {
        data: Record<string, unknown> | null
        error: { code: string; param?: string } | null
      },
    }
  }
  try {
    return await fn(request)
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    )
  }
}

describe('Phase 07b renewals service', () => {
  it('lists approaching and expired agreement/warranty drafts, excludes out-of-window and non-eligible statuses, and never sends or mutates', async () => {
    const db = makeFakePrisma()
    const b = makeFakeBilling()
    const service = createRenewalsService({
      prisma: db.prisma,
      billing: b.billing,
      now: () => NOW,
    })

    const res = await service.list('org_1')
    expect(res.error).toBeNull()
    expect(res.data).not.toBeNull()

    const items = res.data!.items
    // Ordered by dueAt ascending:
    // 1. eng_2 warranty (-4d)
    // 2. agr_2_standalone_expired (-2d)
    // 3. agr_1 (+7d)
    // 4. eng_1 warranty (+12d)
    // 5. agr_3_exact_boundary (+30d)
    expect(items.map((item) => item.id)).toEqual([
      'ren_war_eng_2',
      'ren_agr_agr_2_standalone_expired',
      'ren_agr_agr_1',
      'ren_war_eng_1',
      'ren_agr_agr_3_exact_boundary',
    ])

    for (const draft of items) {
      expect(renewalReminderDraftSchema.parse(draft)).toEqual(draft)
      expect(draft.status).toBe('draft')
      expect(draft.autoSent).toBe(false)
      expect(draft.requiresHumanReview).toBe(true)
    }

    // Expired engagement warranty enriched via Engagement.primaryContactId + contacts.list
    expect(items[0]).toMatchObject({
      id: 'ren_war_eng_2',
      kind: 'warranty_expiry',
      billingCustomerId: 'cus_beta',
      customerName: 'Beta Industries',
      engagementId: 'eng_2',
      engagementKey: 'ENG-2',
      engagementName: 'Beta Aftercare',
      agreementId: null,
      agreementNumber: null,
      agreementTitle: null,
      daysRemaining: -4,
      isExpired: true,
      recipientContactId: 'cnt_beta_alt',
      recipientName: 'Grace Hopper',
      recipientEmail: 'grace@beta.test',
      recipientUnavailable: false,
    })

    // Expired standalone agreement with missing billing customer gracefully nulls enrichment
    expect(items[1]).toMatchObject({
      id: 'ren_agr_agr_2_standalone_expired',
      kind: 'agreement_expiry',
      billingCustomerId: 'cus_missing',
      customerName: null,
      engagementId: null,
      engagementKey: null,
      engagementName: null,
      agreementId: 'agr_2_standalone_expired',
      agreementNumber: 2,
      agreementTitle: 'Master Services Agreement',
      daysRemaining: -2,
      isExpired: true,
      recipientContactId: null,
      recipientName: null,
      recipientEmail: null,
    })

    // Approaching agreement linked to engagement uses primary contact & engagement metadata
    expect(items[2]).toMatchObject({
      id: 'ren_agr_agr_1',
      kind: 'agreement_expiry',
      billingCustomerId: 'cus_acme',
      customerName: 'Acme Corporation',
      engagementId: 'eng_1',
      engagementKey: 'ENG-1',
      engagementName: 'Acme Portal Build',
      agreementId: 'agr_1',
      agreementNumber: 1,
      agreementTitle: 'Portal Build SOW',
      daysRemaining: 7,
      isExpired: false,
      recipientContactId: 'cnt_acme',
      recipientName: 'Ada Lovelace',
      recipientEmail: 'ada@acme.test',
    })

    // Zero writes to DB or Billing
    expect(db.updateManyGuard).not.toHaveBeenCalled()
    expect(db.updateGuard).not.toHaveBeenCalled()
    expect(db.createGuard).not.toHaveBeenCalled()
    expect(b.quoteCreateSpy).not.toHaveBeenCalled()
    expect(b.quoteSendSpy).not.toHaveBeenCalled()
    expect(b.projectCreateSpy).not.toHaveBeenCalled()
  })

  it('supports withinDays, includeExpired=false, kind, billingCustomerId, engagementId, and pagination', async () => {
    const db = makeFakePrisma()
    const b = makeFakeBilling()
    const service = createRenewalsService({
      prisma: db.prisma,
      billing: b.billing,
      now: () => NOW,
    })

    // Exclude expired items
    const nonExpired = await service.list('org_1', { includeExpired: 'false' })
    expect(nonExpired.error).toBeNull()
    expect(nonExpired.data!.items.map((d) => d.id)).toEqual([
      'ren_agr_agr_1',
      'ren_war_eng_1',
      'ren_agr_agr_3_exact_boundary',
    ])

    // Wider window (100 days) picks up eng_3 closed engagement (+45d) & agr_4 (+90d)
    const wider = await service.list('org_1', {
      withinDays: '100',
      includeExpired: false,
    })
    expect(wider.error).toBeNull()
    expect(wider.data!.items.map((d) => d.id)).toEqual([
      'ren_agr_agr_1',
      'ren_war_eng_1',
      'ren_agr_agr_3_exact_boundary',
      'ren_war_eng_3',
      'ren_agr_agr_4_out_of_window',
    ])

    // Kind filter
    const warrantyOnly = await service.list('org_1', {
      kind: 'warranty_expiry',
      withinDays: 60,
    })
    expect(warrantyOnly.error).toBeNull()
    expect(warrantyOnly.data!.items.map((d) => d.id)).toEqual([
      'ren_war_eng_2',
      'ren_war_eng_1',
      'ren_war_eng_3',
    ])

    // Pagination
    const page1 = await service.list('org_1', { limit: 2, offset: 1 })
    expect(page1.error).toBeNull()
    expect(page1.data!.totalCount).toBe(5)
    expect(page1.data!.hasMore).toBe(true)
    expect(page1.data!.items.map((d) => d.id)).toEqual([
      'ren_agr_agr_2_standalone_expired',
      'ren_agr_agr_1',
    ])

    // Engagement-scoped renewals
    const eng1 = await service.listForEngagement('org_1', 'eng_1')
    expect(eng1.error).toBeNull()
    expect(eng1.data!.items.map((d) => d.id)).toEqual([
      'ren_agr_agr_1',
      'ren_war_eng_1',
    ])
  })

  it('enforces tenant isolation and gracefully handles absent or failing billing', async () => {
    const db = makeFakePrisma()

    // Absent billing
    const noBillingService = createRenewalsService({
      prisma: db.prisma,
      now: () => NOW,
    })
    const noBillingRes = await noBillingService.list('org_1', {
      engagementId: 'eng_1',
    })
    expect(noBillingRes.error).toBeNull()
    expect(noBillingRes.data!.items[0]).toMatchObject({
      customerName: null,
      recipientContactId: null,
      recipientName: null,
      recipientEmail: null,
      recipientUnavailable: true,
      status: 'draft',
      autoSent: false,
    })

    // Throwing billing client
    const brokenBilling: CustomersBilling = {
      createClient() {
        throw new Error('Billing down')
      },
    }
    const brokenService = createRenewalsService({
      prisma: db.prisma,
      billing: brokenBilling,
      now: () => NOW,
    })
    const brokenRes = await brokenService.list('org_1', {
      engagementId: 'eng_1',
    })
    expect(brokenRes.error).toBeNull()
    expect(brokenRes.data!.items).toHaveLength(2)
    expect(brokenRes.data!.items[0]!.customerName).toBeNull()
    expect(brokenRes.data!.items.every((item) => item.recipientUnavailable)).toBe(true)

    // Cross-tenant isolation
    const org2List = await noBillingService.list('org_2')
    expect(org2List.error).toBeNull()
    expect(org2List.data!.items.map((d) => d.id)).toEqual([
      'ren_war_eng_other_tenant',
      'ren_agr_agr_other_tenant',
    ])

    const crossTenantEng = await noBillingService.listForEngagement(
      'org_2',
      'eng_1'
    )
    expect(crossTenantEng.data).toBeNull()
    expect(crossTenantEng.error?.code).toBe(
      'projects/customers-engagement-not-found'
    )
  })

  it('falls back to contacts.list primary contact and billing customer email when primaryContact is absent', async () => {
    const db = makeFakePrisma()
    const contactFallbackBilling: CustomersBilling = {
      createClient() {
        return {
          customers: {
            async list() {
              return {
                data: {
                  data: [
                    {
                      object: 'customer',
                      id: 'cus_acme',
                      customerType: 'CORE_ORGANIZATION',
                      customerKind: 'BUSINESS',
                      organizationId: 'org_acme',
                      userId: null,
                      externalReference: null,
                      name: 'Acme Corporation',
                      organizationName: 'Acme Corporation',
                      email: 'ap@acme.test',
                      phone: null,
                      workPhone: null,
                      defaultCurrency: 'USD',
                      status: 'ACTIVE',
                      primaryContact: null,
                    },
                  ],
                },
                error: null,
              }
            },
            contacts: {
              async list(_orgId: string, customerId: string) {
                if (customerId === 'cus_acme') {
                  return {
                    data: {
                      data: [
                        {
                          object: 'contact',
                          id: 'cnt_secondary',
                          userId: null,
                          salutation: null,
                          firstName: 'Bob',
                          lastName: 'Builder',
                          email: 'bob@acme.test',
                          workPhone: null,
                          mobilePhone: null,
                          isPrimary: false,
                        },
                        {
                          object: 'contact',
                          id: 'cnt_primary_listed',
                          userId: null,
                          salutation: null,
                          firstName: 'Ada',
                          lastName: 'Lovelace',
                          email: 'ada@acme.test',
                          workPhone: null,
                          mobilePhone: null,
                          isPrimary: true,
                        },
                      ],
                    },
                    error: null,
                  }
                }
                return { data: { data: [] }, error: null }
              },
            },
          },
        } as unknown as ReturnType<CustomersBilling['createClient']>
      },
    }

    const contactService = createRenewalsService({
      prisma: db.prisma,
      billing: contactFallbackBilling,
      now: () => NOW,
    })
    const fromContactsRes = await contactService.list('org_1', {
      engagementId: 'eng_1',
    })
    expect(fromContactsRes.error).toBeNull()
    expect(fromContactsRes.data!.items[0]).toMatchObject({
      status: 'draft',
      autoSent: false,
      requiresHumanReview: true,
      recipientContactId: 'cnt_primary_listed',
      recipientName: 'Ada Lovelace',
      recipientEmail: 'ada@acme.test',
    })

    const emailFallbackBilling: CustomersBilling = {
      createClient() {
        return {
          customers: {
            async list() {
              return {
                data: {
                  data: [
                    {
                      object: 'customer',
                      id: 'cus_acme',
                      customerType: 'CORE_ORGANIZATION',
                      customerKind: 'BUSINESS',
                      organizationId: 'org_acme',
                      userId: null,
                      externalReference: null,
                      name: 'Acme Corporation',
                      organizationName: 'Acme Corporation',
                      email: 'ap@acme.test',
                      phone: null,
                      workPhone: null,
                      defaultCurrency: 'USD',
                      status: 'ACTIVE',
                      primaryContact: null,
                    },
                  ],
                },
                error: null,
              }
            },
          },
        } as unknown as ReturnType<CustomersBilling['createClient']>
      },
    }

    const emailService = createRenewalsService({
      prisma: db.prisma,
      billing: emailFallbackBilling,
      now: () => NOW,
    })
    const fromEmailRes = await emailService.list('org_1', {
      engagementId: 'eng_1',
    })
    expect(fromEmailRes.error).toBeNull()
    expect(fromEmailRes.data!.items[0]).toMatchObject({
      status: 'draft',
      autoSent: false,
      requiresHumanReview: true,
      customerName: 'Acme Corporation',
      recipientContactId: null,
      recipientName: 'Acme Corporation',
      recipientEmail: 'ap@acme.test',
    })
    expect(db.updateManyGuard).not.toHaveBeenCalled()
    expect(db.updateGuard).not.toHaveBeenCalled()
    expect(db.createGuard).not.toHaveBeenCalled()
  })
})

describe('Phase 07b client changelog service', () => {
  it('generates deterministic changelog from accepted deliverables only, enriched with approval, goal, release, and issues', async () => {
    const db = makeFakePrisma()
    const service = createChangelogService({
      prisma: db.prisma,
      now: () => NOW,
    })

    const res = await service.getEngagementChangelog('org_1', 'eng_1')
    expect(res.error).toBeNull()
    expect(res.data).not.toBeNull()

    const payload = res.data!
    expect(engagementChangelogSchema.parse(payload)).toEqual(payload)
    expect(payload).toMatchObject({
      object: 'projects.engagement-changelog',
      engagementId: 'eng_1',
      engagementKey: 'ENG-1',
      engagementName: 'Acme Portal Build',
      generatedAt: NOW,
      hasMore: false,
      totalCount: 4,
    })

    // Most recent acceptedAt first, tie-break by deliverableId ascending
    expect(payload.entries.map((e) => e.deliverableId)).toEqual([
      'dlv_newer',
      'dlv_tie_a',
      'dlv_tie_b',
      'dlv_older',
    ])

    // Conditional acceptance entry with release and no issues
    expect(payload.entries[0]).toEqual({
      deliverableId: 'dlv_newer',
      name: 'Checkout Flow',
      description: 'Multi-step client checkout flow.',
      projectId: 'prj_1',
      acceptedAt: NOW - 2 * DAY,
      approvalDecision: 'conditional',
      approvalExceptions: 'Follow-up accessibility check on footer contrast',
      previewUrl: null,
      goal: null,
      release: {
        id: 'rel_2',
        name: 'v1.1.0 Checkout Patch',
        description: null,
        status: 'released',
        releaseDate: NOW - 2 * DAY,
        releasedAt: NOW - 2 * DAY,
      },
      issues: [],
    })

    // Soft-deleted goal excluded
    expect(payload.entries[2]!.goal).toBeNull()

    // Accepted deliverable with goal, release, and ordered non-deleted issues
    expect(payload.entries[3]).toEqual({
      deliverableId: 'dlv_older',
      name: 'Marketing Website',
      description: 'Public marketing pages and responsive navigation.',
      projectId: 'prj_1',
      acceptedAt: NOW - 5 * DAY,
      approvalDecision: 'approved',
      approvalExceptions: null,
      previewUrl: 'https://preview.acme.test/v1',
      goal: {
        id: 'goal_1',
        name: 'Public Launch Milestone',
      },
      release: {
        id: 'rel_1',
        name: 'v1.0.0 Launch',
        description: 'Initial production rollout',
        status: 'released',
        releaseDate: NOW - 6 * DAY,
        releasedAt: NOW - 5 * DAY,
      },
      issues: [
        { id: 'iss_1', identifier: 'PORTAL-5', title: 'Build hero section' },
        { id: 'iss_2', identifier: 'PORTAL-12', title: 'Fix mobile nav menu' },
      ],
    })

    // Pagination
    const paged = await service.getEngagementChangelog('org_1', 'eng_1', {
      limit: 2,
      offset: 1,
    })
    expect(paged.error).toBeNull()
    expect(paged.data!.totalCount).toBe(4)
    expect(paged.data!.hasMore).toBe(true)
    expect(paged.data!.entries.map((e) => e.deliverableId)).toEqual([
      'dlv_tie_a',
      'dlv_tie_b',
    ])
  })

  it('never leaks vault pointers, restricted documents, or internal notes and isolates tenants', async () => {
    const db = makeFakePrisma()
    const service = createChangelogService({
      prisma: db.prisma,
      now: () => NOW,
    })

    const res = await service.getEngagementChangelog('org_1', 'eng_1')
    expect(res.error).toBeNull()

    const serialized = JSON.stringify(res.data)
    expect(serialized).not.toContain('vault://')
    expect(serialized).not.toContain('vaultPointer')
    expect(serialized).not.toContain('root-db-password')
    expect(serialized).not.toContain('restricted')
    expect(serialized).not.toContain('secret_internal_escalation')
    expect(serialized).not.toContain('secret_should_not_appear')
    expect(serialized).not.toContain('Internal ops note')

    expect(db.documentRegisterEntry.findMany).not.toHaveBeenCalled()
    expect(db.clientRequest.findMany).not.toHaveBeenCalled()

    // Cross-tenant engagement is hidden as 404
    const crossTenant = await service.getEngagementChangelog('org_2', 'eng_1')
    expect(crossTenant.data).toBeNull()
    expect(crossTenant.error?.code).toBe(
      'projects/customers-engagement-not-found'
    )
  })

  it('excludes active non-client-visible goals and archived issues, and resolves subject-linked deliverable approvals', async () => {
    const db = makeFakePrisma()
    db.rows.goals.push({
      id: 'goal_internal_active',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      key: 'INTERNAL-ONLY',
      name: 'Internal Refactoring Milestone (Confidential)',
      summary: 'Do not expose to client',
      description: 'Internal architecture goal',
      status: 'completed',
      targetDate: null,
      completedAt: BigInt(NOW - 1 * DAY),
      clientVisible: false,
      deletedAt: null,
    })
    db.rows.issues.push({
      id: 'iss_archived_rel1',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      number: 100,
      identifier: 'PORTAL-100',
      title: 'Archived internal task',
      description: null,
      summary: null,
      status: 'done',
      typeKey: 'task',
      workItemTypeId: 'wit_1',
      goalId: 'goal_1',
      releaseId: 'rel_1',
      archivedAt: BigInt(NOW - 1 * DAY),
      deletedAt: null,
    })
    db.rows.approvals.push({
      id: 'apr_subject_fallback',
      tenantId: 'ten_1',
      subjectType: 'deliverable',
      subjectId: 'dlv_fallback',
      subjectHash: 'h_fallback',
      objectIdentity: null,
      kind: 'client',
      decision: 'approved',
      exceptions: null,
      approverUserId: null,
      approverContactId: 'cnt_acme',
      method: 'portal',
      evidenceFileId: null,
      requestedByUserId: 'usr_1',
      requestedAt: BigInt(NOW - 2 * DAY),
      decidedAt: BigInt(NOW - 1 * DAY),
    })
    db.rows.deliverables.push({
      id: 'dlv_fallback',
      tenantId: 'ten_1',
      engagementId: 'eng_1',
      projectId: 'prj_1',
      goalId: 'goal_internal_active',
      releaseId: null,
      name: 'Subject-Linked Deliverable',
      description: 'Uses internal goal and subject-linked approval.',
      status: 'accepted',
      targetAt: null,
      acceptanceApprovalId: null,
      previewUrl: null,
      createdAt: BigInt(NOW - 10 * DAY),
      updatedAt: BigInt(NOW - 1 * DAY),
    })

    const service = createChangelogService({
      prisma: db.prisma,
      now: () => NOW,
    })
    const res = await service.getEngagementChangelog('org_1', 'eng_1')
    expect(res.error).toBeNull()

    const fallbackEntry = res.data!.entries.find(
      (entry) => entry.deliverableId === 'dlv_fallback'
    )
    expect(fallbackEntry).toMatchObject({
      deliverableId: 'dlv_fallback',
      acceptedAt: NOW - 1 * DAY,
      approvalDecision: 'approved',
      approvalExceptions: null,
      goal: null,
    })
    expect(JSON.stringify(res.data)).not.toContain(
      'Internal Refactoring Milestone'
    )
    expect(JSON.stringify(res.data)).not.toContain('PORTAL-100')

    const olderEntry = res.data!.entries.find(
      (entry) => entry.deliverableId === 'dlv_older'
    )
    expect(olderEntry?.issues.map((issue) => issue.identifier)).toEqual([
      'PORTAL-5',
      'PORTAL-12',
    ])
  })
})

describe('Phase 07b HTTP routes & auth/module gates', () => {
  it('serves GET /renewals, GET /engagements/:engagementId/renewals, and GET /engagements/:engagementId/changelog', async () => {
    const h = createHttpHarness()
    const base = '/v1/organizations/org_1/x/customers'

    await withHttp(h.app, async (request) => {
      const renewals = await request(
        `${base}/renewals?includeExpired=false&withinDays=30`
      )
      expect(renewals.status).toBe(200)
      expect(renewals.body.error).toBeNull()
      expect(renewals.body.data).toMatchObject({
        object: 'list',
        generatedAt: NOW,
        has_more: false,
        total_count: 3,
      })

      const engRenewals = await request(`${base}/engagements/eng_1/renewals`)
      expect(engRenewals.status).toBe(200)
      expect(engRenewals.body.data).toMatchObject({
        object: 'list',
        total_count: 2,
      })

      const changelog = await request(
        `${base}/engagements/eng_1/changelog?limit=2`
      )
      expect(changelog.status).toBe(200)
      expect(changelog.body.error).toBeNull()
      expect(changelog.body.data).toMatchObject({
        object: 'projects.engagement-changelog',
        engagementId: 'eng_1',
        engagementKey: 'ENG-1',
        hasMore: true,
        totalCount: 4,
      })

      const badWindow = await request(`${base}/renewals?withinDays=0`)
      expect(badWindow.status).toBe(400)
      expect(badWindow.body.error?.code).toBe('projects/invalid-request')

      const missingEng = await request(
        `${base}/engagements/eng_missing/changelog`
      )
      expect(missingEng.status).toBe(404)
      expect(missingEng.body.error?.code).toBe(
        'projects/customers-engagement-not-found'
      )
    })
  })

  it('enforces customers module gate, scope auth, and allows operator-read on GET endpoints', async () => {
    const gated = createHttpHarness({
      gate: () => (_req, res) => {
        res.status(403).json({
          data: null,
          error: { code: 'projects/module-disabled', message: 'Disabled' },
        })
      },
    })
    const base = '/v1/organizations/org_1/x/customers'

    await withHttp(gated.app, async (request) => {
      for (const path of [
        `${base}/renewals`,
        `${base}/engagements/eng_1/renewals`,
        `${base}/engagements/eng_1/changelog`,
      ]) {
        const res = await request(path)
        expect(res.status).toBe(403)
        expect(res.body.error?.code).toBe('projects/module-disabled')
      }
    })

    const forbidden = createHttpHarness({
      authorizeScope: async () => ({ ok: false, reason: 'forbidden' }),
    })
    await withHttp(forbidden.app, async (request) => {
      const res = await request(`${base}/renewals`)
      expect(res.status).toBe(403)
      expect(res.body.error?.code).toBe('projects/forbidden')
    })

    const unauth = createHttpHarness({
      authorizeScope: async () => ({ ok: false, reason: 'unauthorized' }),
    })
    await withHttp(unauth.app, async (request) => {
      const res = await request(`${base}/engagements/eng_1/changelog`)
      expect(res.status).toBe(401)
      expect(res.body.error?.code).toBe('projects/unauthorized')
    })

    const operatorRead = createHttpHarness({ role: 'operator-read' })
    await withHttp(operatorRead.app, async (request) => {
      expect((await request(`${base}/renewals`)).status).toBe(200)
      expect(
        (await request(`${base}/engagements/eng_1/renewals`)).status
      ).toBe(200)
      expect(
        (await request(`${base}/engagements/eng_1/changelog`)).status
      ).toBe(200)
    })
  })
})
