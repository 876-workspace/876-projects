import type { Result } from '@876/projects'
import type {
  CapabilityDto,
  CatalogDto,
  CatalogRequirement,
  CreateCapabilityInput,
  CreateOfferingInput,
  GenerationResultDto,
  OfferingDto,
  SelectionDto,
  SyncDeliveryLibraryInput,
  SyncLibraryResultDto,
} from '@876/projects/delivery-library'
import type { ActionResult } from './finish'
import {
  type DeliveryLibraryWebContext,
  getDeliveryLibraryClient,
} from './delivery-library-loaders'
import { deliveryLibraryErrorMessage } from './errors'

type Done<T> = { ok: true; data: T } | { ok: false; message: string }

export type SyncLibraryActionResult = Done<SyncLibraryResultDto>

const failure = (message: string): { ok: false; message: string } => ({
  ok: false,
  message,
})

const MISSING_CLIENT = 'Delivery Library extension client is not available.'

async function run<T>(
  ctx: DeliveryLibraryWebContext,
  body: (
    lib: NonNullable<ReturnType<typeof getDeliveryLibraryClient>>
  ) => Promise<Result<T>>
): Promise<Done<T>> {
  const lib = getDeliveryLibraryClient(ctx.client)
  if (!lib) return failure(MISSING_CLIENT)
  try {
    const res = await body(lib)
    return res.error !== null
      ? failure(deliveryLibraryErrorMessage(res.error))
      : { ok: true, data: res.data }
  } catch (error) {
    return failure(deliveryLibraryErrorMessage(error))
  }
}

export function syncDeliveryLibrary(
  ctx: DeliveryLibraryWebContext,
  input: SyncDeliveryLibraryInput = {}
): Promise<SyncLibraryActionResult> {
  if (input.channel !== undefined && !['stable', 'canary'].includes(input.channel)) {
    return Promise.resolve(failure('Invalid sync channel.'))
  }
  return run(ctx, (lib) =>
    lib.syncLibrary(ctx.organizationId, {
      ...(input.channel ? { channel: input.channel } : {}),
      ...(input.dryRun !== undefined ? { dryRun: input.dryRun } : {}),
    })
  )
}

export function seedCatalog(
  ctx: DeliveryLibraryWebContext
): Promise<Done<CatalogDto>> {
  return run(ctx, (lib) => lib.seedCatalog(ctx.organizationId))
}

export function createOffering(
  ctx: DeliveryLibraryWebContext,
  input: { name: string; kind: string; description: string }
): Promise<Done<OfferingDto>> {
  const name = input.name.trim()
  const description = input.description.trim()
  if (!name) return Promise.resolve(failure('Offering name is required.'))
  if (!description) return Promise.resolve(failure('Offering description is required.'))
  return run(ctx, (lib) =>
    lib.createOffering(ctx.organizationId, {
      name,
      description,
      kind: input.kind as CreateOfferingInput['kind'],
    })
  )
}

export function updateOffering(
  ctx: DeliveryLibraryWebContext,
  offeringId: string,
  input: {
    name?: string
    kind?: string
    description?: string
    status?: string
    baseCapabilityId?: string | null
  }
): Promise<Done<OfferingDto>> {
  return run(ctx, (lib) =>
    lib.updateOffering(ctx.organizationId, offeringId, {
      ...(input.name?.trim() ? { name: input.name.trim() } : {}),
      ...(input.description?.trim() ? { description: input.description.trim() } : {}),
      ...(input.kind ? { kind: input.kind as CreateOfferingInput['kind'] } : {}),
      ...(input.status ? { status: input.status as 'active' | 'retired' } : {}),
      ...(input.baseCapabilityId !== undefined
        ? { baseCapabilityId: input.baseCapabilityId }
        : {}),
    })
  )
}

export function deleteOffering(
  ctx: DeliveryLibraryWebContext,
  offeringId: string
): Promise<ActionResult> {
  return run(ctx, (lib) => lib.deleteOffering(ctx.organizationId, offeringId)).then(
    (res) => (res.ok ? { ok: true } : res)
  )
}

const REQUIREMENT_HELP =
  'Each requirement starts with "# Title", then a summary line, "- " acceptance criteria, optional "! " exclusions and an optional "@high" priority.'

/** Parses the requirements text format shown in the capability editor. */
export function parseRequirementsText(
  text: string
): { ok: true; requirements: CatalogRequirement[] } | { ok: false; message: string } {
  const requirements: CatalogRequirement[] = []
  let current: {
    title: string
    summary: string[]
    acceptanceCriteria: string[]
    exclusions: string[]
    priority: CatalogRequirement['priority']
  } | null = null
  const flush = (): string | null => {
    if (!current) return null
    const summary = current.summary.join(' ').trim()
    if (!summary) return `Requirement "${current.title}" needs a summary line.`
    if (current.acceptanceCriteria.length === 0) {
      return `Requirement "${current.title}" needs at least one "- " acceptance criterion.`
    }
    requirements.push({
      title: current.title,
      summary,
      acceptanceCriteria: current.acceptanceCriteria,
      priority: current.priority,
      exclusions: current.exclusions,
    })
    current = null
    return null
  }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    if (line.startsWith('# ')) {
      const problem = flush()
      if (problem) return { ok: false, message: problem }
      current = {
        title: line.slice(2).trim(),
        summary: [],
        acceptanceCriteria: [],
        exclusions: [],
        priority: 'medium',
      }
      continue
    }
    if (!current) {
      return { ok: false, message: `${REQUIREMENT_HELP} Text before the first "# Title" was ignored.` }
    }
    if (line.startsWith('- ')) current.acceptanceCriteria.push(line.slice(2).trim())
    else if (line.startsWith('! ')) current.exclusions.push(line.slice(2).trim())
    else if (/^@(urgent|high|medium|low)$/.test(line)) {
      current.priority = line.slice(1) as CatalogRequirement['priority']
    } else current.summary.push(line)
  }
  const problem = flush()
  return problem ? { ok: false, message: problem } : { ok: true, requirements }
}

export function formatRequirementsText(
  requirements: readonly CatalogRequirement[]
): string {
  return requirements
    .map((requirement) =>
      [
        `# ${requirement.title}`,
        requirement.summary,
        `@${requirement.priority}`,
        ...requirement.acceptanceCriteria.map((item) => `- ${item}`),
        ...requirement.exclusions.map((item) => `! ${item}`),
      ].join('\n')
    )
    .join('\n\n')
}

export type CapabilityFormInput = {
  offeringId?: string | null
  name: string
  description: string
  kind: string
  requirementsText: string
  effortMinHours: string
  effortMaxHours: string
  integrationName?: string
  integrationSetup?: string
  integrationAccess?: string
}

function buildCapabilityBody(
  input: CapabilityFormInput
): { ok: true; body: Omit<CreateCapabilityInput, 'offeringId'> } | { ok: false; message: string } {
  const name = input.name.trim()
  const description = input.description.trim()
  if (!name) return failure('Capability name is required.')
  if (!description) return failure('Capability description is required.')
  const min = Number(input.effortMinHours)
  const max = Number(input.effortMaxHours)
  if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max < min) {
    return failure('Effort hours must be numbers with the maximum at least the minimum.')
  }
  const parsed = parseRequirementsText(input.requirementsText)
  if (!parsed.ok) return parsed
  const integration = input.kind === 'integration'
  const target = integration
    ? {
        name: input.integrationName?.trim() ?? '',
        setup: input.integrationSetup?.trim() ?? '',
        access: input.integrationAccess?.trim() ?? '',
      }
    : null
  if (target && (!target.name || !target.setup || !target.access)) {
    return failure('An integration capability needs the target application, its setup and the access it needs.')
  }
  return {
    ok: true,
    body: {
      name,
      description,
      kind: input.kind as 'base',
      requirements: parsed.requirements,
      effortMinHours: min,
      effortMaxHours: max,
      integrationTarget: target,
    },
  }
}

export function createCapability(
  ctx: DeliveryLibraryWebContext,
  input: CapabilityFormInput
): Promise<Done<CapabilityDto>> {
  const built = buildCapabilityBody(input)
  if (!built.ok) return Promise.resolve(built)
  return run(ctx, (lib) =>
    lib.createCapability(ctx.organizationId, {
      ...built.body,
      offeringId: input.offeringId ?? null,
    })
  )
}

export function updateCapability(
  ctx: DeliveryLibraryWebContext,
  capabilityId: string,
  input: CapabilityFormInput
): Promise<Done<CapabilityDto>> {
  const built = buildCapabilityBody(input)
  if (!built.ok) return Promise.resolve(built)
  return run(ctx, (lib) => lib.updateCapability(ctx.organizationId, capabilityId, built.body))
}

export function deleteCapability(
  ctx: DeliveryLibraryWebContext,
  capabilityId: string
): Promise<ActionResult> {
  return run(ctx, (lib) => lib.deleteCapability(ctx.organizationId, capabilityId)).then(
    (res) => (res.ok ? { ok: true } : res)
  )
}

export function addPriceLink(
  ctx: DeliveryLibraryWebContext,
  capabilityId: string,
  input: { billingItemId: string; pricing: string; unitLabel?: string }
): Promise<ActionResult> {
  const billingItemId = input.billingItemId.trim()
  if (!billingItemId) return Promise.resolve(failure('Enter the Billing item ID to link.'))
  const pricing = input.pricing === 'per_unit' ? 'per_unit' : 'fixed'
  const unitLabel = input.unitLabel?.trim()
  if (pricing === 'per_unit' && !unitLabel) {
    return Promise.resolve(failure('A per-unit price needs a unit label such as "table" or "page".'))
  }
  return run(ctx, (lib) =>
    lib.addPriceLink(ctx.organizationId, capabilityId, {
      billingItemId,
      pricing,
      unitLabel: pricing === 'per_unit' ? unitLabel : null,
    })
  ).then((res) => (res.ok ? { ok: true } : res))
}

export function removePriceLink(
  ctx: DeliveryLibraryWebContext,
  capabilityId: string,
  priceLinkId: string
): Promise<ActionResult> {
  return run(ctx, (lib) => lib.removePriceLink(ctx.organizationId, capabilityId, priceLinkId)).then(
    (res) => (res.ok ? { ok: true } : res)
  )
}

export function addStarterLink(
  ctx: DeliveryLibraryWebContext,
  capabilityId: string,
  input: { path: string; commitSha: string }
): Promise<ActionResult> {
  const path = input.path.trim()
  const commitSha = input.commitSha.trim()
  if (!path) return Promise.resolve(failure('Choose a library resource to link.'))
  if (!/^[0-9a-f]{7,64}$/i.test(commitSha)) {
    return Promise.resolve(failure('The library resource is not pinned to a committed SHA yet; commit the library first.'))
  }
  return run(ctx, (lib) =>
    lib.addStarterLink(ctx.organizationId, capabilityId, { path, commitSha })
  ).then((res) => (res.ok ? { ok: true } : res))
}

export function removeStarterLink(
  ctx: DeliveryLibraryWebContext,
  capabilityId: string,
  starterLinkId: string
): Promise<ActionResult> {
  return run(ctx, (lib) => lib.removeStarterLink(ctx.organizationId, capabilityId, starterLinkId)).then(
    (res) => (res.ok ? { ok: true } : res)
  )
}

export function createSelection(
  ctx: DeliveryLibraryWebContext,
  input: {
    engagementId: string
    offeringId: string
    picks: ReadonlyArray<{ capabilityId: string; quantity: number }>
  }
): Promise<Done<SelectionDto>> {
  if (!input.engagementId.trim()) return Promise.resolve(failure('Choose an engagement.'))
  if (!input.offeringId.trim()) return Promise.resolve(failure('Choose an offering.'))
  return run(ctx, (lib) =>
    lib.createSelection(ctx.organizationId, {
      engagementId: input.engagementId.trim(),
      offeringId: input.offeringId.trim(),
      capabilities: input.picks.map((pick) => ({ ...pick })),
    })
  )
}

export function generateSelection(
  ctx: DeliveryLibraryWebContext,
  selectionId: string,
  input: { projectName?: string } = {}
): Promise<Done<GenerationResultDto>> {
  return run(ctx, (lib) =>
    lib.generateSelection(ctx.organizationId, selectionId, {
      authorUserId: ctx.userId,
      ...(input.projectName?.trim() ? { projectName: input.projectName.trim() } : {}),
    })
  )
}

export async function runDeliveryLibrarySyncAction(
  ctx: DeliveryLibraryWebContext,
  input: SyncDeliveryLibraryInput = {}
): Promise<ActionResult> {
  const res = await syncDeliveryLibrary(ctx, input)
  return res.ok ? { ok: true } : res
}
