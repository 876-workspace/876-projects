import { createBillingQuote } from '../../customers/billing.js'
import type { BaselinesService } from '../../customers/baselines.service.js'
import type { ChangeOrderDto } from '../../customers/baselines.serializers.js'
import type {
  CreateChangeOrderInput,
  CreateChangeOrderQuoteInput,
  CreateScopeBaselineInput,
} from '../../customers/baselines.schemas.js'

import {
  buildExternalPinTitle,
  buildExternalPinUrl,
  clipText,
  ensureRequirementWorkItemTypeId,
  REQUIREMENT_WORK_ITEM_TYPE_DEFAULTS,
  unwrapSdkResult,
  type GenerationClients,
} from '../generator/generate-project.js'
import type { PinnedLibraryResource } from '../types.js'
import type { CatalogBilling } from './billing.js'
import { CatalogError, conflict, fromServiceError, invalid } from './errors.js'
import type { GenerateSelectionInput, SelectedCapability } from './schemas.js'
import type {
  CapabilityDto,
  CatalogEngagements,
  CatalogPrisma,
  CatalogService,
  PreviewLineDto,
  SelectionDto,
  SelectionGeneratedDto,
} from './service.js'

export type GenerationDeps = {
  catalog: CatalogService
  prisma: () => CatalogPrisma
  billing: CatalogBilling
  engagements: CatalogEngagements
  baselines: Pick<
    BaselinesService,
    'createScopeBaseline' | 'createChangeOrder' | 'createChangeOrderQuote'
  >
  /** Resolves a recorded starter path at its pinned commit; null when it no longer exists. */
  resolvePin: (path: string, commitSha: string) => Promise<PinnedLibraryResource | null>
}

export type GenerationResultDto = {
  object: 'projects.delivery-library.generation'
  mode: 'initial' | 'change-order'
  /** True when this call created nothing because the selection was already generated. */
  alreadyGenerated: boolean
  selection: SelectionDto
  counts: { goals: number; issues: number; acceptanceCriteria: number; resourcePins: number }
}

const slug = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '') || 'capability'

function countsOf(selection: SelectionDto): GenerationResultDto['counts'] {
  const generated = selection.generated
  return {
    goals: generated?.goals.length ?? 0,
    issues: generated?.issues.length ?? 0,
    acceptanceCriteria:
      generated?.issues.reduce((sum, issue) => sum + issue.acceptanceCriterionIds.length, 0) ?? 0,
    resourcePins: generated?.resourcePinIds.length ?? 0,
  }
}

type Quantities = Map<string, number>
const quantitiesOf = (capabilities: SelectedCapability[]): Quantities =>
  new Map(capabilities.map((entry) => [entry.capabilityId, entry.quantity]))

export function createGenerationService(deps: GenerationDeps) {
  const db = () => deps.prisma()

  async function save(
    tenantId: string,
    id: string,
    data: Record<string, unknown>
  ): Promise<void> {
    await db().engagementSelection.updateMany({
      where: { id, tenantId },
      data: { ...data, updatedAt: deps.catalog.nowSeconds() },
    })
  }

  function quoteLines(lines: PreviewLineDto[]): {
    currency: string
    lines: Array<{ itemId: string; description: string; quantity: number }>
  } {
    if (lines.length === 0) {
      throw new CatalogError(
        422,
        'projects/delivery-library-no-priced-capabilities',
        'None of the selected capabilities has a price link, so there is nothing to quote.'
      )
    }
    const unpriced = lines.find((line) => line.unitAmount === null || line.lineAmount === null)
    if (unpriced) {
      throw new CatalogError(
        422,
        'projects/delivery-library-billing-amount-missing',
        'A linked Billing item has no default selling price, so it cannot be quoted.',
        { details: { capabilityId: unpriced.capabilityId, billingItemId: unpriced.billingItemId } }
      )
    }
    const currencies = new Set(lines.map((line) => line.currency))
    if (currencies.size !== 1 || currencies.has(null)) {
      throw new CatalogError(
        422,
        'projects/delivery-library-currency-mismatch',
        'The linked Billing items must share one currency with a default selling price.'
      )
    }
    return {
      currency: lines[0]!.currency!,
      lines: lines.map((line) => ({
        itemId: line.billingItemId,
        description: clipText(
          line.pricing === 'per_unit' && line.unitLabel
            ? `${line.capabilityName} (${line.unitLabel})`
            : line.capabilityName,
          2000
        ),
        quantity: line.quantity,
      })),
    }
  }

  /**
   * Goals, requirement Issues, acceptance criteria for capabilities. Every created
   * record is checkpointed before the next one, and anything already recorded in
   * `existing` is reused, so a retry never recreates (or collides on) earlier work.
   */
  async function materialize(params: {
    organizationId: string
    clients: GenerationClients
    selection: SelectionDto
    capabilities: CapabilityDto[]
    projectId: string
    offeringName: string
    existing: SelectionGeneratedDto | null
    checkpoint: (generated: SelectionGeneratedDto) => Promise<void>
  }): Promise<SelectionGeneratedDto> {
    const { organizationId, clients, selection, capabilities, projectId, checkpoint } = params
    const orgId = organizationId
    await ensureRequirementWorkItemTypeId(clients, orgId)
    const generated: SelectionGeneratedDto = params.existing ?? { goals: [], issues: [], resourcePinIds: [], pinsCreated: false }
    let position = 0
    for (const [index, capability] of capabilities.entries()) {
      let goal = generated.goals.find((item) => item.capabilityId === capability.id)
      if (!goal) {
        const created = unwrapSdkResult(
          await clients.goals.create(orgId, {
            projectId,
            key: `${slug(capability.name)}-${selection.id.slice(-6)}`,
            name: clipText(capability.name, 100),
            summary: clipText(capability.description, 280),
            description: `${capability.description}\n\nCatalog capability \`${capability.id}\` of offering \`${selection.offeringId}\` (selection \`${selection.id}\`).`,
            position: index,
          }),
          `create goal for capability "${capability.name}"`
        )
        goal = { id: created.id, key: created.key, name: created.name, capabilityId: capability.id }
        generated.goals.push(goal)
        await checkpoint(generated)
      }
      for (const requirement of capability.requirements) {
        const title = clipText(requirement.title, 300)
        let entry = generated.issues.find((item) => item.capabilityId === capability.id && item.title === title)
        if (!entry) {
          const lines = [
            requirement.summary,
            '',
            `- **Offering:** \`${params.offeringName}\` (\`${selection.offeringId}\`)`,
            `- **Capability:** \`${capability.name}\` (\`${capability.id}\`)`,
            `- **Selection:** \`${selection.id}\``,
          ]
          if (requirement.exclusions.length > 0) {
            lines.push('', '### Out of Scope / Exclusions', ...requirement.exclusions.map((item) => `- ${item}`))
          }
          const issue = unwrapSdkResult(
            await clients.issues.create(orgId, {
              projectId,
              typeKey: REQUIREMENT_WORK_ITEM_TYPE_DEFAULTS.key,
              goalId: goal.id,
              title,
              summary: clipText(requirement.summary, 280),
              description: lines.join('\n'),
              priority: requirement.priority,
              position,
            }),
            `create requirement issue "${requirement.title}"`
          )
          entry = {
            issueId: issue.id,
            identifier: issue.identifier,
            title: issue.title,
            capabilityId: capability.id,
            acceptanceCriterionIds: [],
          }
          generated.issues.push(entry)
          await checkpoint(generated)
        }
        position += 1
        for (let cIndex = entry.acceptanceCriterionIds.length; cIndex < requirement.acceptanceCriteria.length; cIndex++) {
          const criterion = unwrapSdkResult(
            await clients.delivery.acceptanceCriteria.create(orgId, entry.issueId, {
              description: requirement.acceptanceCriteria[cIndex]!,
              position: cIndex,
              status: 'pending',
            }),
            `create acceptance criterion ${cIndex + 1} for "${requirement.title}"`
          )
          entry.acceptanceCriterionIds.push(criterion.id)
          await checkpoint(generated)
        }
      }
    }
    return generated
  }

  async function createPins(params: {
    organizationId: string
    clients: GenerationClients
    projectId: string
    starters: SelectionDto['starters']
    authorUserId?: string
    existingIds: string[]
    onPin: (ids: string[]) => Promise<void>
  }): Promise<string[]> {
    const ids: string[] = [...params.existingIds]
    const seen = new Set<string>()
    let ordinal = 0
    for (const starter of params.starters) {
      const key = `${starter.path}@${starter.commitSha}`
      if (seen.has(key)) continue
      seen.add(key)
      // Pins already created by an earlier attempt are kept, in the same order.
      if (ordinal++ < params.existingIds.length) continue
      const pin = await deps.resolvePin(starter.path, starter.commitSha)
      if (!pin) {
        throw new CatalogError(
          422,
          'projects/delivery-library-pin-unresolved',
          `The starter "${starter.path}" does not exist at commit ${starter.commitSha}.`,
          { details: { path: starter.path, commitSha: starter.commitSha } }
        )
      }
      const created = unwrapSdkResult(
        await params.clients.resourcePins.create(params.organizationId, params.projectId, {
          kind: 'external-link',
          url: buildExternalPinUrl(pin),
          title: buildExternalPinTitle(pin, pin.key),
          position: ids.length,
          ...(params.authorUserId ? { authorUserId: params.authorUserId } : {}),
        }),
        `create resource pin for "${starter.path}"`
      )
      ids.push(created.id)
      await params.onPin(ids)
    }
    return ids
  }

  async function resolveProject(
    organizationId: string,
    clients: GenerationClients,
    engagement: { id: string; name: string; projects: Array<{ projectId: string; role: string }> },
    input: GenerateSelectionInput
  ): Promise<string> {
    if (input.projectId) {
      if (!engagement.projects.some((item) => item.projectId === input.projectId)) {
        throw invalid('The project is not linked to the engagement.', 'projectId')
      }
      return input.projectId
    }
    const linked = engagement.projects.find((item) => item.role === 'primary') ?? engagement.projects[0]
    if (linked) return linked.projectId
    const engagementsClient = clients.engagements ?? clients.extensions?.engagements
    if (!engagementsClient) {
      throw new CatalogError(
        503,
        'projects/delivery-library-host-unavailable',
        'Engagements client is required to link a new project to the engagement.'
      )
    }
    const project = unwrapSdkResult(
      await clients.projects.create(organizationId, { name: input.projectName ?? engagement.name }),
      'create project'
    )
    unwrapSdkResult(
      await engagementsClient.linkProject(organizationId, engagement.id, {
        projectId: project.id,
        role: 'primary',
      }),
      'link project to engagement'
    )
    return project.id
  }

  const LEASE_SECONDS = 300n

  /**
   * Takes the selection for this call with a conditional status update, so two
   * concurrent generates cannot both proceed. A `generating` selection whose last
   * checkpoint is older than the lease belongs to a crashed run and is taken over.
   */
  async function claim(tenantId: string, selection: SelectionDto): Promise<boolean> {
    const now = deps.catalog.nowSeconds()
    const fresh = await db().engagementSelection.updateMany({
      where: { id: selection.id, tenantId, status: 'selected' },
      data: { status: 'generating', updatedAt: now },
    })
    if (fresh.count === 1) return true
    if (selection.status !== 'generating' || now - BigInt(selection.updatedAt) <= LEASE_SECONDS) return false
    const takeover = await db().engagementSelection.updateMany({
      where: { id: selection.id, tenantId, status: 'generating', updatedAt: BigInt(selection.updatedAt) },
      data: { updatedAt: now },
    })
    return takeover.count === 1
  }

  async function release(tenantId: string, selectionId: string): Promise<void> {
    await db().engagementSelection.updateMany({
      where: { id: selectionId, tenantId, status: 'generating' },
      data: { status: 'selected', updatedAt: deps.catalog.nowSeconds() },
    })
  }

  return {
    async generate(
      organizationId: string,
      selectionId: string,
      clients: GenerationClients,
      input: GenerateSelectionInput,
      authorizeProjectWrite?: (projectId: string) => Promise<void>
    ): Promise<GenerationResultDto> {
      const tenantId = await deps.catalog.tenantIdFor(organizationId)
      const selection = await deps.catalog.getSelection(organizationId, selectionId)
      if (selection.status === 'generated') {
        if (selection.projectId) await authorizeProjectWrite?.(selection.projectId)
        return { object: 'projects.delivery-library.generation', mode: selection.changeOrderId ? 'change-order' : 'initial', alreadyGenerated: true, selection, counts: countsOf(selection) }
      }
      if (selection.status === 'superseded') {
        throw conflict('A superseded selection cannot be generated.')
      }
      if (!(await claim(tenantId, selection))) {
        const current = await deps.catalog.getSelection(organizationId, selectionId)
        if (current.status === 'generated') {
          if (current.projectId) await authorizeProjectWrite?.(current.projectId)
          return { object: 'projects.delivery-library.generation', mode: current.changeOrderId ? 'change-order' : 'initial', alreadyGenerated: true, selection: current, counts: countsOf(current) }
        }
        throw conflict('This selection is already being generated.', 'projects/delivery-library-generation-in-progress')
      }
      try {
        // Re-read under the lock: progress checkpointed by an earlier attempt is reused.
        const locked = await deps.catalog.getSelection(organizationId, selectionId)
        return await generateLocked(organizationId, tenantId, locked, clients, input, authorizeProjectWrite)
      } catch (error) {
        await release(tenantId, selectionId)
        throw error
      }
    },
  }

  async function generateLocked(
    organizationId: string,
    tenantId: string,
    initial: SelectionDto,
    clients: GenerationClients,
    input: GenerateSelectionInput,
    authorizeProjectWrite?: (projectId: string) => Promise<void>
  ): Promise<GenerationResultDto> {
      let selection = initial
      const priorRow = await db().engagementSelection.findFirst({
        where: { tenantId, engagementId: selection.engagementId, status: 'generated', id: { not: selection.id } },
        orderBy: { createdAt: 'desc' },
      })
      const prior = priorRow ? deps.catalog.toSelection(priorRow as Record<string, unknown>) : null
      const mode = prior ? 'change-order' : 'initial'

      const engagementResult = await deps.engagements.getEngagement(organizationId, selection.engagementId)
      if (engagementResult.error !== null) throw fromServiceError(engagementResult.error)
      const engagement = engagementResult.data
      if (!engagement.billingProjectId) {
        throw new CatalogError(
          422,
          'projects/customers-billing-project-required',
          'The engagement needs a Billing project before a quote can be drafted.',
          { param: 'billingProjectId' }
        )
      }

      const offering = await deps.catalog.getOfferingRow(organizationId, selection.offeringId)
      const priorQuantities = prior ? quantitiesOf(prior.capabilities) : new Map<string, number>()
      const quantities = quantitiesOf(selection.capabilities)
      const added = selection.capabilities.filter((entry) => !priorQuantities.has(entry.capabilityId))
      const removedIds = [...priorQuantities.keys()].filter((id) => !quantities.has(id))
      const modified = selection.capabilities.filter(
        (entry) => priorQuantities.has(entry.capabilityId) && priorQuantities.get(entry.capabilityId) !== entry.quantity
      )
      if (prior && added.length === 0 && removedIds.length === 0 && modified.length === 0) {
        throw conflict('The selection is identical to the current generated selection.', 'projects/delivery-library-no-selection-change')
      }
      const allIds = [...new Set([...selection.capabilities.map((c) => c.capabilityId), ...removedIds])]
      const capabilities = await deps.catalog.loadCapabilityDtos(organizationId, allIds)
      const capabilityById = new Map(capabilities.map((item) => [item.id, item]))
      const toBuild = (prior ? added : selection.capabilities).map((entry) => capabilityById.get(entry.capabilityId)!)
      const addedIds = new Set(toBuild.map((item) => item.id))

      const projectId = prior?.projectId ?? selection.projectId ?? (await resolveProject(organizationId, clients, engagement, input))
      await authorizeProjectWrite?.(projectId)

      // Stage 1: Goals, Issues and acceptance criteria (checkpointed).
      let generated = await materialize({
        organizationId,
        clients,
        selection,
        capabilities: toBuild,
        projectId,
        offeringName: offering.name,
        existing: selection.generated,
        checkpoint: (progress) => save(tenantId, selection.id, { projectId, generated: progress }),
      })
      selection = { ...selection, projectId, generated }

      // Stage 2: starter pins for the capabilities built by this selection.
      if (!generated.pinsCreated) {
        const ids = await createPins({
          organizationId,
          clients,
          projectId,
          starters: selection.starters.filter((starter) => addedIds.has(starter.capabilityId)),
          authorUserId: input.authorUserId,
          existingIds: generated.resourcePinIds,
          onPin: (pinIds) => save(tenantId, selection.id, { generated: { ...generated, resourcePinIds: pinIds } }),
        })
        generated = { ...generated, resourcePinIds: ids, pinsCreated: true }
        await save(tenantId, selection.id, { generated })
        selection = { ...selection, generated }
      }

      if (!prior) {
        // Stage 3: Billing quote draft; stage 4: ScopeBaseline draft that points at it.
        let quoteId = selection.quoteId
        if (!quoteId) {
          const priced = await deps.catalog.priceLines(organizationId, selection.capabilities)
          const built = quoteLines(priced.lines)
          const quote = await createBillingQuote(
            deps.billing,
            organizationId,
            {
              customerId: engagement.billingCustomerId,
              billingProjectId: engagement.billingProjectId,
              currency: built.currency,
              lines: built.lines,
              notes: `Draft quote for engagement selection ${selection.id}.`,
            },
            { idempotencyKey: `delivery-catalog-quote:${selection.id}` }
          )
          if (quote.error !== null) throw fromServiceError(quote.error)
          quoteId = quote.data.id
          await save(tenantId, selection.id, { quoteId })
          selection = { ...selection, quoteId }
        }
        if (!selection.baselineId) {
          const exclusions = [
            ...new Set(toBuild.flatMap((item) => item.requirements.flatMap((req) => req.exclusions))),
          ]
          const snapshot: CreateScopeBaselineInput = {
            requirements: generated.issues.map((issue) => ({
              issueId: issue.issueId,
              title: issue.title,
              acceptance:
                capabilityById
                  .get(issue.capabilityId)
                  ?.requirements.find((req) => clipText(req.title, 300) === issue.title)
                  ?.acceptanceCriteria ?? [],
            })),
            deliverables: generated.goals.map((goal) => ({ id: goal.id, name: goal.name })),
            exclusions,
            assumptions: [],
            quoteId,
          }
          const baseline = await deps.baselines.createScopeBaseline(organizationId, engagement.id, snapshot)
          if (baseline.error !== null) throw fromServiceError(baseline.error)
          await save(tenantId, selection.id, { baselineId: baseline.data.id })
          selection = { ...selection, baselineId: baseline.data.id }
        }
      } else {
        // A later selection change is a ChangeOrder against the generated baseline; the baseline is never edited.
        if (!selection.changeOrderId) {
          const scopeChanges: NonNullable<NonNullable<CreateChangeOrderInput['impact']>['scopeChanges']> = [
            ...toBuild.flatMap((capability) =>
              capability.requirements.map((req) => ({
                kind: 'added' as const,
                title: req.title,
                acceptance: req.acceptanceCriteria,
              }))
            ),
            ...removedIds.map((id) => ({
              kind: 'removed' as const,
              title: capabilityById.get(id)?.name ?? id,
              acceptance: [] as string[],
            })),
            ...modified.map((entry) => ({
              kind: 'modified' as const,
              title: `${capabilityById.get(entry.capabilityId)?.name ?? entry.capabilityId} (quantity ${priorQuantities.get(entry.capabilityId)} to ${entry.quantity})`,
              acceptance: [] as string[],
            })),
          ]
          const effort = toBuild.reduce(
            (sum, item) => ({ low: sum.low + item.effortMinHours, high: sum.high + item.effortMaxHours }),
            { low: 0, high: 0 }
          )
          const changeOrder = await deps.baselines.createChangeOrder(organizationId, {
            engagementId: engagement.id,
            fromBaselineId: prior.baselineId!,
            title: clipText(`Selection change: ${offering.name}`, 300),
            impact: {
              scopeChanges,
              ...(toBuild.length > 0
                ? { effortEstimate: { ...effort, unit: 'hours' as const } }
                : {}),
            },
            issueIds: generated.issues.map((issue) => issue.issueId),
          } satisfies CreateChangeOrderInput)
          if (changeOrder.error !== null) throw fromServiceError(changeOrder.error)
          await save(tenantId, selection.id, { changeOrderId: changeOrder.data.id, baselineId: prior.baselineId })
          selection = { ...selection, changeOrderId: changeOrder.data.id, baselineId: prior.baselineId }
          await quoteChangeOrder(organizationId, tenantId, selection, changeOrder.data, added, modified, priorQuantities)
        }
      }

      // Finalise: this selection becomes current and the previous one is superseded.
      // One transaction: the previous selection is never superseded without this one becoming current.
      await db().$transaction(async (tx) => {
        const now = deps.catalog.nowSeconds()
        if (prior) {
          await tx.engagementSelection.updateMany({
            where: { id: prior.id, tenantId, status: 'generated' },
            data: { status: 'superseded', updatedAt: now },
          })
        }
        const done = await tx.engagementSelection.updateMany({
          where: { id: selection.id, tenantId, status: 'generating' },
          data: { status: 'generated', ...(prior ? { supersedesId: prior.id } : {}), updatedAt: now },
        })
        if (done.count !== 1) throw conflict('The selection is no longer being generated.')
      })
      const finalSelection = await deps.catalog.getSelection(organizationId, selection.id)
      return {
        object: 'projects.delivery-library.generation',
        mode,
        alreadyGenerated: false,
        selection: finalSelection,
        counts: countsOf(finalSelection),
      }
  }

  async function quoteChangeOrder(
    organizationId: string,
    tenantId: string,
    selection: SelectionDto,
    changeOrder: ChangeOrderDto,
    added: SelectedCapability[],
    modified: SelectedCapability[],
    priorQuantities: Quantities
  ): Promise<void> {
    const deltas: SelectedCapability[] = [
      ...added,
      ...modified
        .map((entry) => ({
          capabilityId: entry.capabilityId,
          quantity: entry.quantity - (priorQuantities.get(entry.capabilityId) ?? 0),
        }))
        .filter((entry) => entry.quantity > 0),
    ]
    if (deltas.length === 0) return
    const priced = await deps.catalog.priceLines(organizationId, deltas)
    // Fixed price links bill once with the capability; only added capabilities carry them.
    const addedIds = new Set(added.map((entry) => entry.capabilityId))
    const lines = priced.lines.filter((line) => line.pricing === 'per_unit' || addedIds.has(line.capabilityId))
    if (lines.length === 0) return
    const built = quoteLines(lines)
    const result = await deps.baselines.createChangeOrderQuote(organizationId, changeOrder.id, {
      currency: built.currency,
      lines: built.lines,
      notes: `Draft quote for selection change ${selection.id}.`,
      idempotencyKey: `delivery-catalog-co-quote:${selection.id}`,
    } satisfies CreateChangeOrderQuoteInput)
    if (result.error !== null) throw fromServiceError(result.error)
  }
}
