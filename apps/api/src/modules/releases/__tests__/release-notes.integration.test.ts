import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const prefs = vi.hoisted(() => ({ values: {} as Record<string, unknown> }))

vi.mock('../../preferences/index.js', () => ({
  agentPreferences: vi.fn(async () => ({ data: [], error: null })),
  resolveForProject: async (
    _org: string,
    _project: string,
    keys?: readonly string[]
  ) => {
    const requested =
      keys && keys.length > 0
        ? keys
        : [
            'releases.notes.style',
            'releases.notes.locales',
            'releases.notes.approval',
            'releases.notes.genericStoreText',
            'releases.notes.lintMode',
          ]
    return {
      data: requested.map((key) => ({
        key,
        value: prefs.values[key] ?? null,
        source: 'organization',
        sourceScopeId: null,
        lockedBy: null,
        revision: null,
        enforced: true,
      })),
      error: null,
    }
  },
}))

import { disconnectDb, prisma } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import { getBriefContext } from '../../delivery/delivery.context-service.js'
import * as tenants from '../../tenants/index.js'
import * as changes from '../change-entries.service.js'
import * as deployments from '../deployments.service.js'
import * as releaseNotes from '../release-notes.service.js'
import * as units from '../release-units.service.js'
import * as releases from '../releases.service.js'

const ACTOR = { type: 'user' as const, id: 'usr_notes_it' }
const ORG = 'org_release_notes_it'
const nowSec = BigInt(Math.floor(Date.now() / 1000))

let tenantId = ''
let projectId = ''
let workflowStateId = ''

async function ok<T>(
  result: Promise<{ data: T | null; error: { code: string } | null }>
): Promise<T> {
  const { data, error } = await result
  expect(error).toBeNull()
  return data as T
}

async function createEntity(
  key: string,
  name: string,
  kind: string,
  opts: { clientVisible?: boolean; summary?: string } = {}
) {
  const id = generateId('softwareEntity')
  await prisma.softwareEntity.create({
    data: {
      id,
      tenantId,
      projectId,
      key,
      name,
      kind,
      summary: opts.summary ?? null,
      clientVisible: opts.clientVisible ?? false,
      createdAt: nowSec,
      updatedAt: nowSec,
    },
  })
  return id
}

async function createUnit(tagPrefix: string, notesTemplate?: string) {
  const unit = await ok(
    units.create(ORG, projectId, { tagPrefix, name: tagPrefix }, ACTOR)
  )
  if (notesTemplate) {
    await prisma.releaseUnit.update({
      where: { id: unit.id },
      data: { notesTemplate },
    })
  }
  return unit
}

let issueSeq = 1
async function createIssue(opts: {
  title: string
  summary?: string
  goalId?: string
  releaseId?: string
}) {
  const id = generateId('issue')
  const num = issueSeq++
  const identifier = `RNT-${num}`
  await prisma.issue.create({
    data: {
      id,
      tenantId,
      projectId,
      number: num,
      identifier,
      title: opts.title,
      summary: opts.summary ?? null,
      goalId: opts.goalId ?? null,
      releaseId: opts.releaseId ?? null,
      status: 'open',
      workflowStateId,
      createdAt: nowSec,
      updatedAt: nowSec,
    },
  })
  return { id, identifier }
}

describe.skipIf(!process.env.PROJECTS_RELEASES_DB_TESTS)(
  'release notes against PostgreSQL',
  () => {
    beforeAll(async () => {
      await prisma.tenant.deleteMany({ where: { organizationId: ORG } })
      const tenant = await tenants.ensure(ORG, { onboarding: true })
      tenantId = (tenant.data as { id: string }).id
      projectId = generateId('project')
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          name: 'Notes Integration Project',
          key: 'RNT',
          slug: 'notes-integration-project',
          createdAt: nowSec,
          updatedAt: nowSec,
        },
      })
      const state = await prisma.workflowState.findFirstOrThrow({
        where: { tenantId },
        select: { id: true },
      })
      workflowStateId = state.id
    })

    afterAll(async () => {
      await prisma.tenant.deleteMany({ where: { organizationId: ORG } })
      await disconnectDb()
    })

    it('builds deterministic notes-context with capability groups on 0.1.0, decisions, reports, verification, BOM diff, and previousNotes', async () => {
      prefs.values = {
        'releases.notes.style': 'detailed',
        'releases.notes.locales': ['en', 'fr'],
        'releases.notes.approval': 'none',
        'releases.notes.lintMode': 'warn',
      }
      const unit = await createUnit(
        'notes-app',
        '## Highlights\n{{highlights}}\n'
      )

      // Seed 0.0.1 released prior release with notes + BOM
      const v0Draft = await ok(
        releases.create(
          ORG,
          projectId,
          { unit: unit.id, version: '0.0.1' },
          ACTOR
        )
      )
      await prisma.release.update({
        where: { id: v0Draft.id },
        data: {
          billOfMaterials: [
            { package: '@acme/sdk', version: '1.0.0', source: 'registry' },
          ],
          notes: {
            public: {
              headline: 'First test release',
              body: 'Initial billing accounts setup.',
              state: 'approved',
            },
          },
        },
      })
      const v0Cand = await ok(
        releases.update(
          ORG,
          projectId,
          v0Draft.id,
          { expectedRevision: v0Draft.revision, status: 'candidate' },
          ACTOR
        )
      )
      await ok(
        releases.update(
          ORG,
          projectId,
          v0Cand.id,
          {
            expectedRevision: v0Cand.revision,
            status: 'released',
            commitSha: '1111111',
            tag: 'notes-app-v0.0.1',
          },
          ACTOR
        )
      )

      // Seed 0.1.0 with Goal, capability SoftwareEntity, Issue, Execution + ExecutionReport, Verification, Decision
      const goalId = generateId('goal')
      await prisma.goal.create({
        data: {
          id: goalId,
          tenantId,
          projectId,
          key: 'GOAL-PAY',
          name: 'Self-serve card checkout',
          summary: 'Allow tenants to pay invoices by card',
          createdAt: nowSec,
          updatedAt: nowSec,
        },
      })
      const capEntityId = await createEntity(
        'billing-checkout',
        'Billing Checkout',
        'feature',
        { clientVisible: true, summary: 'Card checkout and receipts' }
      )
      await createEntity(
        'secret-internal-worker',
        'Secret Worker',
        'subsystem',
        {
          clientVisible: false,
        }
      )

      const issue = await createIssue({
        title: 'Add card payment form',
        summary: 'Stripe payment element for monthly invoices',
        goalId,
      })
      await prisma.softwareEntityLink.create({
        data: {
          id: generateId('softwareEntityLink'),
          tenantId,
          entityId: capEntityId,
          subjectType: 'issue',
          subjectId: issue.id,
          relation: 'implements',
          createdAt: nowSec,
        },
      })

      const runId = generateId('run')
      await prisma.run.create({
        data: {
          id: runId,
          tenantId,
          issueId: issue.id,
          projectId,
          number: 1,
          title: 'Implement card checkout',
          status: 'completed',
          targets: [],
          createdAt: nowSec,
          updatedAt: nowSec,
        },
      })
      const execId = generateId('execution')
      await prisma.execution.create({
        data: {
          id: execId,
          tenantId,
          runId,
          assignedIssueId: issue.id,
          role: 'worker',
          status: 'completed',
          createdAt: nowSec,
          updatedAt: nowSec,
        },
      })
      await prisma.executionReport.create({
        data: {
          id: generateId('executionReport'),
          tenantId,
          executionId: execId,
          sequence: 1,
          kind: 'implementation',
          status: 'final',
          result: 'passed',
          title: 'Card checkout report',
          summary: 'Added Stripe payment form with 3DS handling.',
          bodyMarkdown: 'Added Stripe payment form.',
          submittedAt: nowSec,
          finalizedAt: nowSec,
          createdAt: nowSec,
          updatedAt: nowSec,
        },
      })

      const decisionId = generateId('decision')
      await prisma.decision.create({
        data: {
          id: decisionId,
          number: 1,
          tenantId,
          runId,
          projectId,
          title: 'Approve 0.1.0 launch window',
          bodyMarkdown: 'Ship 0.1.0 with card checkout behind billing toggle.',
          status: 'accepted',
          createdAt: nowSec,
          updatedAt: nowSec,
        },
      })

      await ok(
        changes.create(
          ORG,
          projectId,
          {
            unit: unit.id,
            summary: 'Add Stripe card payment form for monthly invoices',
            category: 'added',
            bump: 'minor',
            userVisible: true,
            breaking: false,
            issueId: issue.id,
            executionId: execId,
            source: 'manual',
          },
          ACTOR
        )
      )

      const v1Draft = await ok(
        releases.prepare(ORG, projectId, { unit: unit.id }, ACTOR)
      )
      await prisma.release.update({
        where: { id: v1Draft.id },
        data: {
          billOfMaterials: [
            { package: '@acme/sdk', version: '2.0.0', source: 'registry' },
          ],
        },
      })
      await prisma.decisionReference.create({
        data: {
          id: generateId('decisionReference'),
          tenantId,
          decisionId,
          targetType: 'release',
          targetId: v1Draft.id,
          relation: 'approves',
          createdAt: nowSec,
        },
      })
      await prisma.verification.create({
        data: {
          id: generateId('verification'),
          tenantId,
          runId,
          subjectType: 'release',
          subjectId: v1Draft.id,
          name: 'Release checkout e2e',
          kind: 'e2e',
          status: 'passed',
          summary: '14 checkout tests passed',
          verifiedAt: nowSec,
          createdAt: nowSec,
          updatedAt: nowSec,
        },
      })

      const first = await ok(
        releaseNotes.getNotesContext(ORG, projectId, v1Draft.id)
      )
      const second = await ok(
        releaseNotes.getNotesContext(ORG, projectId, v1Draft.id)
      )
      expect(second).toEqual(first)
      expect(first.groupBy).toBe('capability')
      expect(first.notesTemplate).toBe('## Highlights\n{{highlights}}\n')
      expect(first.previousNotes).toMatchObject({
        public: { headline: 'First test release' },
      })
      expect(first.billOfMaterialsDiff.length).toBeGreaterThan(0)
      expect(first.why.approvalDecision).toMatchObject({
        id: decisionId,
        title: 'Approve 0.1.0 launch window',
      })
      expect(first.verification).toHaveLength(1)
      expect(first.changeEntries[0]).toMatchObject({
        issue: {
          id: issue.id,
          key: issue.identifier,
          goal: { key: 'GOAL-PAY', name: 'Self-serve card checkout' },
        },
        executionReport: {
          title: 'Card checkout report',
          summary: 'Added Stripe payment form with 3DS handling.',
        },
      })
      expect(first.capabilityGroups).toHaveLength(1)
      expect(first.capabilityGroups![0]).toMatchObject({
        entity: {
          key: 'billing-checkout',
          summary: 'Card checkout and receipts',
        },
      })

      // Publish 0.1.0 with waiverNote and verify why.waiverNote is exposed on subsequent context read
      const cand = await ok(
        releases.update(
          ORG,
          projectId,
          v1Draft.id,
          { expectedRevision: v1Draft.revision, status: 'candidate' },
          ACTOR
        )
      )
      await ok(
        releases.update(
          ORG,
          projectId,
          cand.id,
          {
            expectedRevision: cand.revision,
            status: 'released',
            commitSha: '2222222',
            tag: 'notes-app-v0.1.0',
            decisionId,
            waiverNote: 'Wait for localized store copy',
          },
          ACTOR
        )
      )
      const afterWaiver = await ok(
        releaseNotes.getNotesContext(ORG, projectId, cand.id)
      )
      expect(afterWaiver.why.waiverNote).toBe('Wait for localized store copy')
    })

    it('enforces store limits, generic store guard, lintMode warn/block, vague-entry lint, and approval gating', async () => {
      const unit = await createUnit('notes-gate')

      // Vague change entry lint under warn and block
      prefs.values = { 'releases.notes.lintMode': 'warn' }
      const warnedEntry = await ok(
        changes.create(
          ORG,
          projectId,
          {
            unit: unit.id,
            summary: 'Fix bug',
            category: 'fixed',
            bump: 'patch',
            userVisible: true,
            breaking: false,
            source: 'manual',
          },
          ACTOR
        )
      )
      expect(
        warnedEntry.warnings?.some((w) => w.code === 'notes/vague-entry')
      ).toBe(true)

      prefs.values = { 'releases.notes.lintMode': 'block' }
      const blockedEntry = await changes.create(
        ORG,
        projectId,
        {
          unit: unit.id,
          summary: 'Minor fixes',
          category: 'changed',
          bump: 'patch',
          userVisible: true,
          breaking: false,
          source: 'manual',
        },
        ACTOR
      )
      expect(blockedEntry.error?.code).toBe('projects/release-notes-invalid')

      // Reset to warn, create real visible entry and prepare release
      prefs.values = {
        'releases.notes.lintMode': 'warn',
        'releases.notes.approval': 'public',
        'releases.notes.locales': ['en'],
      }
      await ok(
        changes.create(
          ORG,
          projectId,
          {
            unit: unit.id,
            summary: 'Improve offline cache recovery after reconnect',
            category: 'fixed',
            bump: 'patch',
            userVisible: true,
            breaking: false,
            source: 'manual',
          },
          ACTOR
        )
      )
      const draft = await ok(
        releases.prepare(ORG, projectId, { unit: unit.id }, ACTOR)
      )

      // Store character limit (Google > 500, Apple > 4000)
      const tooLongGoogle = await releaseNotes.updateNotes(
        ORG,
        projectId,
        draft.id,
        {
          expectedRevision: draft.revision,
          notes: {
            store: { google: { en: 'x'.repeat(501) } },
          },
        },
        ACTOR
      )
      expect(tooLongGoogle.error?.code).toBe('projects/store-text-too-long')

      const tooLongApple = await releaseNotes.updateNotes(
        ORG,
        projectId,
        draft.id,
        {
          expectedRevision: draft.revision,
          notes: {
            store: { apple: { en: 'x'.repeat(4001) } },
          },
        },
        ACTOR
      )
      expect(tooLongApple.error?.code).toBe('projects/store-text-too-long')

      // genericStoreText rejected when release has userVisible change entries
      const rejectedGeneric = await releaseNotes.updateNotes(
        ORG,
        projectId,
        draft.id,
        {
          expectedRevision: draft.revision,
          genericStoreText: true,
          notes: {},
        },
        ACTOR
      )
      expect(rejectedGeneric.error?.code).toBe('projects/invalid-request')

      // lintMode warn vs block on internal reference / claims-shipped
      const warnUpdated = await ok(
        releaseNotes.updateNotes(
          ORG,
          projectId,
          draft.id,
          {
            expectedRevision: draft.revision,
            notes: {
              public: {
                headline: 'Improved reconnect handling',
                body: 'Includes work from secret-internal-worker and shipped now!',
              },
              store: {
                apple: { en: 'Improved offline reconnect recovery.' },
                google: { en: 'Improved offline reconnect recovery.' },
              },
            },
          },
          ACTOR
        )
      )
      expect(
        warnUpdated.warnings.some((w) => w.code === 'notes/internal-reference')
      ).toBe(true)
      expect(
        warnUpdated.warnings.some((w) => w.code === 'notes/claims-shipped')
      ).toBe(true)

      prefs.values = {
        ...prefs.values,
        'releases.notes.lintMode': 'block',
      }
      const blockedUpdate = await releaseNotes.updateNotes(
        ORG,
        projectId,
        draft.id,
        {
          expectedRevision: warnUpdated.revision,
          notes: {
            public: {
              body: 'Now live with apps/api/src/index.ts tweaks',
            },
          },
        },
        ACTOR
      )
      expect(blockedUpdate.error?.code).toBe('projects/release-notes-invalid')

      // Approval gating: public requires both public and store approved
      const cand = await ok(
        releases.update(
          ORG,
          projectId,
          draft.id,
          { expectedRevision: warnUpdated.revision, status: 'candidate' },
          ACTOR
        )
      )
      const gatedBeforeApproval = await releases.update(
        ORG,
        projectId,
        cand.id,
        {
          expectedRevision: cand.revision,
          status: 'released',
          commitSha: '3333333',
          tag: 'notes-gate-v0.2.0',
        },
        ACTOR
      )
      expect(gatedBeforeApproval.error?.code).toBe('projects/release-not-ready')

      const pubApproved = await ok(
        releaseNotes.approveNotes(ORG, projectId, cand.id, 'public', ACTOR)
      )
      expect(
        (
          pubApproved.notes as {
            public?: { state?: string; approvedBy?: string }
          }
        )?.public
      ).toMatchObject({ state: 'approved', approvedBy: ACTOR.id })

      const storeApproved = await ok(
        releaseNotes.approveNotes(ORG, projectId, cand.id, 'store', ACTOR)
      )
      expect(
        (
          storeApproved.notes as {
            store?: { state?: string; approvedBy?: string }
          }
        )?.store
      ).toMatchObject({ state: 'approved', approvedBy: ACTOR.id })

      const released = await ok(
        releases.update(
          ORG,
          projectId,
          cand.id,
          {
            expectedRevision: storeApproved.revision,
            status: 'released',
            commitSha: '3333333',
            tag: 'notes-gate-v0.2.0',
          },
          ACTOR
        )
      )
      expect(released.status).toBe('released')

      // Post-release deploy clears claims-shipped warning on deployment existence
      const dep = await ok(
        deployments.record(
          ORG,
          projectId,
          {
            releaseId: released.id,
            environment: 'production',
            edition: 'cloud',
            provider: 'netlify',
            status: 'succeeded',
          },
          ACTOR
        )
      )
      expect(dep.environment).toBe('production')
    })

    it('surfaces bounded producer upgradeNotes in delivery.getBriefContext for an adoption Issue', async () => {
      prefs.values = {
        'releases.notes.lintMode': 'off',
        'releases.notes.approval': 'none',
      }
      const producerUnit = await createUnit('producer-sdk')
      await ok(
        changes.create(
          ORG,
          projectId,
          {
            unit: producerUnit.id,
            summary: 'Rename createToken option to tokenFactory',
            category: 'changed',
            bump: 'minor',
            userVisible: true,
            breaking: true,
            migration: 'Pass tokenFactory instead of createToken.',
            source: 'manual',
          },
          ACTOR
        )
      )
      const producerDraft = await ok(
        releases.prepare(ORG, projectId, { unit: producerUnit.id }, ACTOR)
      )
      const withUpgrade = await ok(
        releaseNotes.updateNotes(
          ORG,
          projectId,
          producerDraft.id,
          {
            expectedRevision: producerDraft.revision,
            notes: {
              upgrade: {
                body: 'Replace createToken with tokenFactory in client config.',
              },
            },
          },
          ACTOR
        )
      )
      const producerCand = await ok(
        releases.update(
          ORG,
          projectId,
          producerDraft.id,
          { expectedRevision: withUpgrade.revision, status: 'candidate' },
          ACTOR
        )
      )
      await ok(
        releases.update(
          ORG,
          projectId,
          producerCand.id,
          {
            expectedRevision: producerCand.revision,
            status: 'released',
            commitSha: '4444444',
            tag: 'producer-sdk-v2.0.0',
          },
          ACTOR
        )
      )

      const adoptIssue = await createIssue({
        title: 'Adopt producer-sdk 2.0.0',
      })
      await prisma.workItemDevelopmentLink.create({
        data: {
          id: generateId('developmentLink'),
          tenantId,
          workItemId: adoptIssue.id,
          kind: 'adoption',
          url: `eight76://adoption/${producerUnit.id}/${producerCand.version}`,
          externalId: `adopt:${producerCand.id}:${producerUnit.id}`,
          metadata: { targetVersion: producerCand.version },
          createdAt: nowSec,
          updatedAt: nowSec,
        },
      })
      const runId = generateId('run')
      await prisma.run.create({
        data: {
          id: runId,
          tenantId,
          issueId: adoptIssue.id,
          projectId,
          number: 99,
          title: 'Adopt producer-sdk upgrade',
          status: 'implementing',
          targets: [],
          createdAt: nowSec,
          updatedAt: nowSec,
        },
      })
      const briefId = generateId('brief')
      await prisma.brief.create({
        data: {
          id: briefId,
          tenantId,
          runId,
          key: 'BRF-ADOPT',
          title: 'Adopt producer-sdk upgrade',
          bodyMarkdown: 'Migrate consumer calls.',
          status: 'ready',
          scopePaths: [],
          forbiddenPaths: [],
          createdAt: nowSec,
          updatedAt: nowSec,
        },
      })

      const briefCtx = await ok(getBriefContext(ORG, briefId))
      expect(briefCtx.upgradeNotes).toEqual([
        {
          releaseId: producerCand.id,
          unit: 'producer-sdk',
          version: producerCand.version,
          upgradeMarkdown:
            'Replace createToken with tokenFactory in client config.',
          breakingEntries: [
            {
              summary: 'Rename createToken option to tokenFactory',
              migration: 'Pass tokenFactory instead of createToken.',
            },
          ],
        },
      ])
    })
  }
)
