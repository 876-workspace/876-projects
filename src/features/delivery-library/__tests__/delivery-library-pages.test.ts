import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Result } from '@876/projects'
import type {
  CatalogDto,
  DiscoveryDraftResultDto,
  GenerationResultDto,
  ResolvedCapabilityDto,
  SelectionDto,
  SelectionPreviewDto,
} from '@876/projects/delivery-library'
import {
  formatRequirementsText,
  parseRequirementsText,
} from '../data/delivery-library-actions'
import type {
  DeliveryLibraryResourceClient,
  DeliveryLibraryWebClient,
} from '../data/delivery-library-loaders'
import { LoadError } from '../data/notice'
import {
  DeliveryLibraryForbidden,
  DeliveryLibraryModuleDisabled,
  DeliveryLibraryOrgPage,
  type DeliveryLibraryOrgPageProps,
  LibraryCatalogView,
  OfferingEditorView,
  SelectionDetailView,
  SelectionPickerView,
  deliveryLibraryHref,
  deliveryLibraryOfferingHref,
  deliveryLibrarySelectHref,
  deliveryLibrarySelectionHref,
  previewCatalogSelection,
  projectDetailHref,
} from '../index'

const actionClientState = vi.hoisted(() => ({
  resolver: null as null | ((organizationId: string, userId: string) => Promise<DeliveryLibraryWebClient | null>),
}))

function registerHostedActionClient(
  resolver: typeof actionClientState.resolver
) {
  actionClientState.resolver = resolver
}

vi.mock('../data/action-client', () => ({
  deliveryLibraryAccess: {
    module: 'delivery-library',
    permission: 'projects.view',
  },
  resolveActionClient: async (organizationId: string, userId: string) => {
    if (!actionClientState.resolver) return null
    const client = await actionClientState.resolver(organizationId, userId)
    return client ? { client, organizationId, userId } : null
  },
}))

const revalidatePath = vi.hoisted(() => vi.fn())
const redirect = vi.hoisted(() =>
  vi.fn((url: string): never => {
    throw new Error(`NEXT_REDIRECT ${url}`)
  })
)

vi.mock('next/cache', () => ({ revalidatePath }))
vi.mock('next/navigation', () => ({ redirect }))

const ok = <T>(data: T): Promise<Result<T>> => Promise.resolve({ data, error: null })
const err = (code: string, message: string): Promise<Result<never>> =>
  Promise.resolve({ data: null, error: { code, message } })

const listEnvelope = <T>(data: T[]) => ({
  object: 'list' as const,
  data,
  has_more: false,
  total_count: data.length,
  url: '/v1/organizations/org_1/x/delivery-library',
})

type El = ReactElement<Record<string, unknown>>

function findExpanded(node: ReactNode, match: (element: El) => boolean): El | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findExpanded(child, match)
      if (hit) return hit
    }
    return null
  }
  if (!isValidElement(node)) return null
  const element = node as El
  if (match(element)) return element
  if (typeof element.type === 'function') {
    const rendered = (element.type as (props: unknown) => ReactNode)(element.props)
    const nested = findExpanded(rendered, match)
    if (nested) return nested
  }
  return findExpanded(element.props.children as ReactNode, match)
}

function collectText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(collectText).join('')
  if (!isValidElement(node)) return ''
  const element = node as El
  if (typeof element.type === 'function') {
    return collectText((element.type as (props: unknown) => ReactNode)(element.props))
  }
  return collectText(element.props.children as ReactNode)
}

const byTestId = (id: string) => (e: El) => e.props['data-testid'] === id
const ofType = (type: unknown) => (e: El) => e.type === type

const SHA = '1111111111111111111111111111111111111111'

const price = (
  id: string,
  capabilityId: string,
  overrides: Partial<ResolvedCapabilityDto['prices'][number]> = {}
): ResolvedCapabilityDto['prices'][number] => ({
  object: 'projects.delivery-library.capability-price',
  id,
  capabilityId,
  billingItemId: `itm_${id}`,
  pricing: 'fixed',
  unitLabel: null,
  itemName: `Item ${id}`,
  unitAmount: '150000',
  currency: 'USD',
  available: true,
  ...overrides,
})

const capability = (
  id: string,
  name: string,
  kind: ResolvedCapabilityDto['kind'],
  prices: ResolvedCapabilityDto['prices'] = []
): ResolvedCapabilityDto => ({
  object: 'projects.delivery-library.capability',
  id,
  offeringId: 'off_1',
  name,
  description: `${name} description`,
  kind,
  requirements: [
    {
      title: `${name} requirement`,
      summary: 'Summary line',
      acceptanceCriteria: ['Works on mobile'],
      priority: 'high',
      exclusions: ['No kitchen printers'],
    },
  ],
  effortMinHours: 8,
  effortMaxHours: 16,
  integrationTarget: null,
  prices,
  starters: [],
  createdAt: 1,
  updatedAt: 1,
})

const MENU = capability('cap_menu', 'Menu and venue', 'base', [price('menu', 'cap_menu')])
const RESERVATIONS = capability('cap_res', 'Reservations', 'addon', [
  price('res', 'cap_res', { pricing: 'per_unit', unitLabel: 'table', unitAmount: '2500' }),
])
const PREORDER = capability('cap_pre', 'Online pre-ordering', 'addon')
const INTEGRATION: ResolvedCapabilityDto = {
  ...capability('cap_int', 'Application integration', 'integration'),
  offeringId: null,
  integrationTarget: { name: 'Billing app', setup: 'Create an API key', access: 'Org admin' },
}

const CATALOG: CatalogDto = {
  object: 'projects.delivery-library.catalog',
  offerings: [
    {
      object: 'projects.delivery-library.offering',
      id: 'off_1',
      name: 'Restaurant site',
      kind: 'website',
      description: 'A restaurant website.',
      baseCapabilityId: 'cap_menu',
      status: 'active',
      createdAt: 1,
      updatedAt: 1,
      capabilities: [MENU, RESERVATIONS, PREORDER],
    },
  ],
  sharedCapabilities: [INTEGRATION],
}

const EMPTY_CATALOG: CatalogDto = { ...CATALOG, offerings: [], sharedCapabilities: [] }

const SELECTION: SelectionDto = {
  object: 'projects.delivery-library.engagement-selection',
  id: 'esl_1',
  engagementId: 'eng_1',
  offeringId: 'off_1',
  capabilities: [
    { capabilityId: 'cap_menu', quantity: 1 },
    { capabilityId: 'cap_res', quantity: 12 },
  ],
  starters: [{ capabilityId: 'cap_menu', path: 'starters/restaurant-site/starter.yaml', commitSha: SHA }],
  catalogRows: { offeringId: 'off_1', capabilityIds: ['cap_menu', 'cap_res'], priceLinkIds: [], starterIds: [] },
  status: 'selected',
  supersedesId: null,
  projectId: null,
  baselineId: null,
  quoteId: null,
  changeOrderId: null,
  generated: null,
  createdAt: 1,
  updatedAt: 1,
}

const PREVIEW: SelectionPreviewDto = {
  object: 'projects.delivery-library.selection-preview',
  selectionId: 'esl_1',
  lines: [
    {
      capabilityId: 'cap_res',
      capabilityName: 'Reservations',
      priceLinkId: 'cpr_1',
      billingItemId: 'itm_res',
      itemName: 'Table booking',
      pricing: 'per_unit',
      unitLabel: 'table',
      quantity: 12,
      unitAmount: '2500',
      currency: 'USD',
      lineAmount: '30000',
    },
  ],
  unpricedCapabilityIds: ['cap_pre'],
  totalsByCurrency: [{ currency: 'USD', amount: '30000' }],
}

const GENERATED: GenerationResultDto = {
  object: 'projects.delivery-library.generation',
  mode: 'initial',
  alreadyGenerated: false,
  selection: {
    ...SELECTION,
    status: 'generated',
    projectId: 'prj_1',
    baselineId: 'sbl_1',
    quoteId: 'quo_1',
    generated: {
      goals: [{ id: 'goal_1', key: 'menu-abc', name: 'Menu', capabilityId: 'cap_menu' }],
      issues: [
        {
          issueId: 'iss_1',
          identifier: 'REQ-1',
          title: 'Menu requirement',
          capabilityId: 'cap_menu',
          acceptanceCriterionIds: ['ac_1'],
        },
      ],
      resourcePinIds: ['pin_1'],
      pinsCreated: true,
    },
  },
  counts: { goals: 1, issues: 1, acceptanceCriteria: 1, resourcePins: 1 },
}

const DISCOVERY: DiscoveryDraftResultDto = {
  offeringId: 'off_1',
  mode: 'catalog-baseline',
  status: 'draft',
  requiresHumanReview: true,
  questions: [
    { topic: 'Menu', question: 'How often does the menu change?', whyItMatters: 'Sets CMS needs.', blueprintCapability: 'cap_menu' },
  ],
  assumptionsToConfirm: ['Menu and venue is included in the base scope.'],
  documentsToRequest: [{ type: 'content', reason: 'Copy is needed.' }],
}

function makeClient(
  overrides: {
    deliveryLibrary?: Partial<DeliveryLibraryResourceClient>
    engagements?: Array<{ id: string; key: string; name: string }>
  } = {}
) {
  const deliveryLibrary = {
    getCatalog: vi.fn(() => ok(CATALOG)),
    seedCatalog: vi.fn(() => ok(CATALOG)),
    listResources: vi.fn(() =>
      ok(
        listEnvelope([
          {
            kind: 'starter' as const,
            key: 'restaurant-site',
            title: 'Restaurant site starter',
            summary: 'Starter',
            path: 'starters/restaurant-site/starter.yaml',
            commitSha: SHA,
            checksum: `sha256:${'a'.repeat(64)}`,
            sourceRepositoryId: 'delivery-library',
          },
        ])
      )
    ),
    syncLibrary: vi.fn(() => err('projects/unavailable', 'not used')),
    createOffering: vi.fn(() => ok({ ...CATALOG.offerings[0]!, id: 'off_new' })),
    updateOffering: vi.fn(() => ok(CATALOG.offerings[0]!)),
    deleteOffering: vi.fn(() => ok({ id: 'off_1', deleted: true as const })),
    createCapability: vi.fn(() => ok(MENU)),
    updateCapability: vi.fn(() => ok(MENU)),
    deleteCapability: vi.fn(() => ok({ id: 'cap_menu', deleted: true as const })),
    addPriceLink: vi.fn(() => ok(MENU.prices[0]!)),
    removePriceLink: vi.fn(() => ok({ id: 'menu', deleted: true as const })),
    addStarterLink: vi.fn(() => err('projects/unavailable', 'not used')),
    removeStarterLink: vi.fn(() => ok({ id: 'x', deleted: true as const })),
    createSelection: vi.fn(() => ok(SELECTION)),
    listSelections: vi.fn(() => ok(listEnvelope<SelectionDto>([]))),
    getSelection: vi.fn(() => ok(SELECTION)),
    previewSelection: vi.fn(() => ok(PREVIEW)),
    generateSelection: vi.fn(() => ok(GENERATED)),
    generateDiscovery: vi.fn(() => ok(DISCOVERY)),
    getProjectPins: vi.fn(() => err('projects/unavailable', 'not used')),
    ...overrides.deliveryLibrary,
  } as unknown as DeliveryLibraryResourceClient

  const engagementsClient = overrides.engagements
    ? { list: vi.fn(() => ok({ data: overrides.engagements! })) }
    : undefined

  const client = {
    deliveryLibrary,
    ...(engagementsClient ? { engagements: engagementsClient } : {}),
  } as unknown as DeliveryLibraryWebClient
  return { client, deliveryLibrary: deliveryLibrary as unknown as Record<string, ReturnType<typeof vi.fn>> }
}

function props(
  client: DeliveryLibraryWebClient,
  overrides: Partial<DeliveryLibraryOrgPageProps> = {}
): DeliveryLibraryOrgPageProps {
  return {
    organizationId: 'org_1',
    userId: 'usr_1',
    actorMembershipId: 'mem_1',
    client,
    path: [],
    searchParams: {},
    ...overrides,
  }
}

async function submit(tree: ReactNode, testId: string, fields: Record<string, string | string[]> = {}) {
  const form = findExpanded(tree, byTestId(testId))
  expect(form, `form ${testId}`).not.toBeNull()
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) {
    for (const entry of Array.isArray(value) ? value : [value]) data.append(key, entry)
  }
  const action = form!.props.action as (fd: FormData) => Promise<void>
  return expect(action(data)).rejects
}

beforeEach(() => {
  revalidatePath.mockClear()
  redirect.mockClear()
  registerHostedActionClient(null)
})

describe('Delivery Library hrefs', () => {
  it('builds catalog, offering, picker, selection and project routes', () => {
    expect(deliveryLibraryHref()).toBe('/x/delivery-library')
    expect(deliveryLibraryOfferingHref('off_1')).toBe('/x/delivery-library/offerings/off_1')
    expect(deliveryLibrarySelectHref({ engagementId: 'eng_1', offeringId: 'off_1' })).toBe(
      '/x/delivery-library/select?engagementId=eng_1&offeringId=off_1'
    )
    expect(deliveryLibrarySelectionHref('esl_1')).toBe('/x/delivery-library/selections/esl_1')
    expect(projectDetailHref('prj 1')).toBe('/projects/prj%201')
  })
})

describe('module and permission states', () => {
  it('renders the module-disabled state without calling the client', async () => {
    const { client, deliveryLibrary } = makeClient()
    const tree = await DeliveryLibraryOrgPage(props(client, { enabledModules: ['customers'] }))
    expect(findExpanded(tree, ofType(DeliveryLibraryModuleDisabled))).not.toBeNull()
    expect(deliveryLibrary.getCatalog).not.toHaveBeenCalled()
  })

  it('distinguishes a disabled module from a forbidden caller', async () => {
    const disabled = makeClient({
      deliveryLibrary: { getCatalog: vi.fn(() => err('projects/module-disabled', 'off')) as never },
    })
    expect(
      findExpanded(await DeliveryLibraryOrgPage(props(disabled.client)), ofType(DeliveryLibraryModuleDisabled))
    ).not.toBeNull()

    const forbidden = makeClient({
      deliveryLibrary: { getCatalog: vi.fn(() => err('projects/forbidden', 'no scope')) as never },
    })
    for (const path of [[], ['select'], ['offerings', 'off_1'], ['selections', 'esl_1']]) {
      const tree = await DeliveryLibraryOrgPage(props(forbidden.client, { path }))
      expect(findExpanded(tree, ofType(DeliveryLibraryForbidden))).not.toBeNull()
      expect(findExpanded(tree, ofType(DeliveryLibraryModuleDisabled))).toBeNull()
    }
  })

  it('shows load errors and a not-found state', async () => {
    const failing = makeClient({
      deliveryLibrary: { getCatalog: vi.fn(() => err('projects/unavailable', 'Billing is down')) as never },
    })
    const tree = await DeliveryLibraryOrgPage(props(failing.client))
    expect(findExpanded(tree, ofType(LoadError))).not.toBeNull()
    expect(collectText(tree)).toContain('Billing is down')

    const { client } = makeClient()
    expect(collectText(await DeliveryLibraryOrgPage(props(client, { path: ['nope'] })))).toContain('not found')
    expect(
      collectText(await DeliveryLibraryOrgPage(props(client, { path: ['offerings', 'off_missing'] })))
    ).toContain('offering was not found')
    expect(
      collectText(await DeliveryLibraryOrgPage(props(client, { searchParams: { error: 'Boom' } })))
    ).toContain('Boom')
  })
})

describe('catalog page', () => {
  it('rechecks the account and organization before a catalog write', async () => {
    const { client, deliveryLibrary } = makeClient()
    const resolveClient = vi.fn(async () => null)
    registerHostedActionClient(resolveClient)
    const tree = await DeliveryLibraryOrgPage(props(client))

    await (await submit(tree, 'create-offering-form', { name: 'Gym site' })).toThrow(
      /Your\+account\+or\+organization\+changed/
    )
    expect(resolveClient).toHaveBeenCalledWith('org_1', 'usr_1')
    expect(deliveryLibrary.createOffering).not.toHaveBeenCalled()
  })

  it('shows offerings with Billing-resolved prices, per-unit labels and unpriced capabilities', async () => {
    const { client } = makeClient()
    const tree = await DeliveryLibraryOrgPage(props(client, { enabledModules: ['delivery-library'] }))
    expect(findExpanded(tree, ofType(LibraryCatalogView))).not.toBeNull()
    const text = collectText(tree)
    expect(text).toContain('Restaurant site')
    expect(text).toContain('1,500.00')
    expect(text).toContain('per table')
    expect(findExpanded(tree, byTestId('capability-unpriced-cap_pre'))).not.toBeNull()
    expect(findExpanded(tree, byTestId('shared-capabilities'))).not.toBeNull()
    expect(findExpanded(tree, byTestId('edit-offering-off_1'))?.props.href).toBe(
      '/x/delivery-library/offerings/off_1'
    )
    expect(findExpanded(tree, byTestId('select-offering-off_1'))?.props.href).toBe(
      '/x/delivery-library/select?offeringId=off_1'
    )
    expect(text).toContain(SHA)
  })

  it('shows an empty state that seeds the starter catalog', async () => {
    const { client, deliveryLibrary } = makeClient({
      deliveryLibrary: { getCatalog: vi.fn(() => ok(EMPTY_CATALOG)) as never },
    })
    registerHostedActionClient(async () => client)
    const tree = await DeliveryLibraryOrgPage(props(client))
    expect(findExpanded(tree, byTestId('catalog-empty'))).not.toBeNull()
    await (await submit(tree, 'seed-catalog-form')).toThrow('NEXT_REDIRECT /x/delivery-library?seeded=1')
    expect(deliveryLibrary.seedCatalog).toHaveBeenCalledWith('org_1')
  })

  it('creates an offering and opens its editor', async () => {
    const { client, deliveryLibrary } = makeClient()
    registerHostedActionClient(async () => client)
    const tree = await DeliveryLibraryOrgPage(props(client))
    await (await submit(tree, 'create-offering-form', { name: ' Gym site ', kind: 'website', description: 'Timetable' })).toThrow(
      'NEXT_REDIRECT /x/delivery-library/offerings/off_new'
    )
    expect(deliveryLibrary.createOffering).toHaveBeenCalledWith('org_1', {
      name: 'Gym site',
      kind: 'website',
      description: 'Timetable',
    })
    await (await submit(tree, 'create-offering-form', { name: '', kind: 'website', description: 'x' })).toThrow(
      'NEXT_REDIRECT /x/delivery-library?error=Offering+name+is+required.'
    )
  })
})

describe('offering editor', () => {
  it('lists capabilities with price and starter forms and a requirements text editor', async () => {
    const { client } = makeClient()
    const tree = await DeliveryLibraryOrgPage(props(client, { path: ['offerings', 'off_1'] }))
    expect(findExpanded(tree, ofType(OfferingEditorView))).not.toBeNull()
    expect(findExpanded(tree, byTestId('capability-editor-cap_menu'))).not.toBeNull()
    expect(findExpanded(tree, byTestId('add-price-form-cap_menu'))).not.toBeNull()
    expect(findExpanded(tree, byTestId('add-starter-form-cap_menu'))).not.toBeNull()
    expect(findExpanded(tree, byTestId('create-capability-form'))).not.toBeNull()
    expect(collectText(tree)).toContain('Integration target')
  })

  it('links a Billing item and rejects an incomplete per-unit price without calling the API', async () => {
    const { client, deliveryLibrary } = makeClient()
    registerHostedActionClient(async () => client)
    const tree = await DeliveryLibraryOrgPage(props(client, { path: ['offerings', 'off_1'] }))
    await (
      await submit(tree, 'add-price-form-cap_res', {
        capabilityId: 'cap_res',
        billingItemId: ' itm_res ',
        pricing: 'per_unit',
        unitLabel: 'table',
      })
    ).toThrow('NEXT_REDIRECT /x/delivery-library/offerings/off_1')
    expect(deliveryLibrary.addPriceLink).toHaveBeenCalledWith('org_1', 'cap_res', {
      billingItemId: 'itm_res',
      pricing: 'per_unit',
      unitLabel: 'table',
    })
    deliveryLibrary.addPriceLink.mockClear()
    await (
      await submit(tree, 'add-price-form-cap_res', {
        capabilityId: 'cap_res',
        billingItemId: 'itm_res',
        pricing: 'per_unit',
        unitLabel: '',
      })
    ).toThrow(/error=A\+per-unit\+price\+needs\+a\+unit\+label/)
    expect(deliveryLibrary.addPriceLink).not.toHaveBeenCalled()
  })

  it('surfaces a Billing validation error from the API on the editor page', async () => {
    const { client } = makeClient({
      deliveryLibrary: { addPriceLink: vi.fn(() => err('projects/validation-error', 'The Billing item could not be found.')) as never },
    })
    registerHostedActionClient(async () => client)
    const tree = await DeliveryLibraryOrgPage(props(client, { path: ['offerings', 'off_1'] }))
    await (await submit(tree, 'add-price-form-cap_menu', { capabilityId: 'cap_menu', billingItemId: 'itm_x', pricing: 'fixed' })).toThrow(
      /error=The\+Billing\+item\+could\+not\+be\+found/
    )
  })

  it('saves a capability parsed from the requirements text and an integration target', async () => {
    const { client, deliveryLibrary } = makeClient()
    registerHostedActionClient(async () => client)
    const tree = await DeliveryLibraryOrgPage(props(client, { path: ['offerings', 'off_1'] }))
    await (
      await submit(tree, 'update-capability-form-cap_menu', {
        capabilityId: 'cap_menu',
        name: 'Menu',
        description: 'Menus',
        kind: 'integration',
        requirementsText: '# Show menu\nWeekly menu\n@high\n- Guests can read it\n! No printing',
        effortMinHours: '4',
        effortMaxHours: '8',
        integrationName: 'Billing app',
        integrationSetup: 'Key',
        integrationAccess: 'Admin',
      })
    ).toThrow('NEXT_REDIRECT /x/delivery-library/offerings/off_1')
    expect(deliveryLibrary.updateCapability).toHaveBeenCalledWith('org_1', 'cap_menu', {
      name: 'Menu',
      description: 'Menus',
      kind: 'integration',
      requirements: [
        {
          title: 'Show menu',
          summary: 'Weekly menu',
          acceptanceCriteria: ['Guests can read it'],
          priority: 'high',
          exclusions: ['No printing'],
        },
      ],
      effortMinHours: 4,
      effortMaxHours: 8,
      integrationTarget: { name: 'Billing app', setup: 'Key', access: 'Admin' },
    })
  })

  it('refuses effort ranges and requirements the API would reject', async () => {
    const { client, deliveryLibrary } = makeClient()
    registerHostedActionClient(async () => client)
    const tree = await DeliveryLibraryOrgPage(props(client, { path: ['offerings', 'off_1'] }))
    await (
      await submit(tree, 'create-capability-form', {
        name: 'X',
        description: 'Y',
        kind: 'addon',
        requirementsText: '# Only a title',
        effortMinHours: '1',
        effortMaxHours: '2',
      })
    ).toThrow(/error=Requirement/)
    await (
      await submit(tree, 'create-capability-form', {
        name: 'X',
        description: 'Y',
        kind: 'addon',
        requirementsText: '',
        effortMinHours: '5',
        effortMaxHours: '2',
      })
    ).toThrow(/error=Effort/)
    expect(deliveryLibrary.createCapability).not.toHaveBeenCalled()
  })

  it('deletes an offering and returns to the catalog', async () => {
    const { client, deliveryLibrary } = makeClient()
    registerHostedActionClient(async () => client)
    const tree = await DeliveryLibraryOrgPage(props(client, { path: ['offerings', 'off_1'] }))
    await (await submit(tree, 'delete-offering-form')).toThrow('NEXT_REDIRECT /x/delivery-library')
    expect(deliveryLibrary.deleteOffering).toHaveBeenCalledWith('org_1', 'off_1')
  })
})

describe('requirements text', () => {
  it('round-trips and reports specific problems', () => {
    const requirements = [
      {
        title: 'Reserve a table',
        summary: 'Guests book online.',
        acceptanceCriteria: ['A guest can request a table'],
        priority: 'urgent' as const,
        exclusions: ['Floor plans'],
      },
    ]
    const parsed = parseRequirementsText(formatRequirementsText(requirements))
    expect(parsed).toEqual({ ok: true, requirements })
    expect(parseRequirementsText('')).toEqual({ ok: true, requirements: [] })
    expect(parseRequirementsText('loose text')).toMatchObject({ ok: false })
    expect(parseRequirementsText('# A\n- b')).toMatchObject({ ok: false, message: expect.stringContaining('summary') })
  })
})

describe('service picker', () => {
  it('asks for an engagement and offering first and uses Customers engagements when available', async () => {
    const { client } = makeClient({ engagements: [{ id: 'eng_1', key: 'ENG-1', name: 'Bistro build' }] })
    const tree = await DeliveryLibraryOrgPage(props(client, { path: ['select'], enabledModules: ['delivery-library', 'customers'] }))
    expect(findExpanded(tree, ofType(SelectionPickerView))).not.toBeNull()
    expect(findExpanded(tree, byTestId('choose-offering-form'))).not.toBeNull()
    expect(findExpanded(tree, byTestId('choose-capabilities-form'))).toBeNull()
    expect(collectText(tree)).toContain('ENG-1 · Bistro build')
  })

  it('previews Billing prices for the chosen capabilities and always includes the base', async () => {
    const { client, deliveryLibrary } = makeClient()
    const tree = await DeliveryLibraryOrgPage(
      props(client, {
        path: ['select'],
        searchParams: { engagementId: 'eng_1', offeringId: 'off_1', cap: ['cap_res'], qty_cap_res: '12' },
      })
    )
    expect(findExpanded(tree, byTestId('choose-capabilities-form'))).not.toBeNull()
    expect(findExpanded(tree, byTestId('price-preview'))).not.toBeNull()
    const text = collectText(findExpanded(tree, byTestId('selection-preview')))
    expect(text).toContain('Menu and venue')
    expect(text).toContain('12 table')
    expect(findExpanded(tree, byTestId('preview-total-USD'))).not.toBeNull()
    expect(text).toContain('1,800.00')
    expect(deliveryLibrary.listSelections).toHaveBeenCalledWith('org_1', 'eng_1')
    expect(deliveryLibrary.generateDiscovery).toHaveBeenCalledWith('org_1', {
      offeringId: 'off_1',
      inquiry: 'Initial discovery scope review for the selected offering.',
    })
    expect(findExpanded(tree, byTestId('discovery-draft'))).not.toBeNull()
    expect(collectText(tree)).toContain('How often does the menu change?')
  })

  it('saves the selection and opens it', async () => {
    const { client, deliveryLibrary } = makeClient()
    registerHostedActionClient(async () => client)
    const tree = await DeliveryLibraryOrgPage(
      props(client, {
        path: ['select'],
        searchParams: { engagementId: 'eng_1', offeringId: 'off_1', cap: ['cap_res'], qty_cap_res: '12' },
      })
    )
    await (
      await submit(tree, 'create-selection-form', {
        engagementId: 'eng_1',
        offeringId: 'off_1',
        cap: ['cap_menu', 'cap_res'],
        qty_cap_menu: '1',
        qty_cap_res: '12',
      })
    ).toThrow('NEXT_REDIRECT /x/delivery-library/selections/esl_1')
    expect(deliveryLibrary.createSelection).toHaveBeenCalledWith('org_1', {
      engagementId: 'eng_1',
      offeringId: 'off_1',
      capabilities: [
        { capabilityId: 'cap_menu', quantity: 1 },
        { capabilityId: 'cap_res', quantity: 12 },
      ],
    })
  })

  it('returns to the picker with the API error when the selection is refused', async () => {
    const { client } = makeClient({
      deliveryLibrary: { createSelection: vi.fn(() => err('projects/validation-error', 'Retired offerings cannot be selected.')) as never },
    })
    registerHostedActionClient(async () => client)
    const tree = await DeliveryLibraryOrgPage(
      props(client, { path: ['select'], searchParams: { engagementId: 'eng_1', offeringId: 'off_1', cap: ['cap_res'] } })
    )
    await (await submit(tree, 'create-selection-form', { engagementId: 'eng_1', offeringId: 'off_1', cap: ['cap_menu'] })).toThrow(
      /NEXT_REDIRECT \/x\/delivery-library\/select\?engagementId=eng_1&offeringId=off_1&error=Retired\+offerings/
    )
  })

  it('shows an empty state when the catalog has no active offerings', async () => {
    const { client } = makeClient({ deliveryLibrary: { getCatalog: vi.fn(() => ok(EMPTY_CATALOG)) as never } })
    const tree = await DeliveryLibraryOrgPage(props(client, { path: ['select'] }))
    expect(findExpanded(tree, byTestId('picker-empty'))).not.toBeNull()
  })
})

describe('previewCatalogSelection', () => {
  it('multiplies per-unit prices, adds the base, ignores unknown capabilities and leaves unpriced out', () => {
    const preview = previewCatalogSelection(CATALOG.offerings[0]!, CATALOG.sharedCapabilities, [
      { capabilityId: 'cap_res', quantity: 3 },
      { capabilityId: 'cap_pre', quantity: 1 },
      { capabilityId: 'cap_other', quantity: 9 },
    ])
    expect(preview.picks.map((pick) => pick.capabilityId).sort()).toEqual(['cap_menu', 'cap_pre', 'cap_res'])
    expect(preview.lines.find((line) => line.capabilityId === 'cap_res')).toMatchObject({ quantity: 3, lineAmount: '7500' })
    expect(preview.unpricedCapabilityIds).toEqual(['cap_pre'])
    expect(preview.totalsByCurrency).toEqual([{ currency: 'USD', amount: '157500' }])
  })
})

describe('selection page', () => {
  it('previews prices and generates requirements and a quote draft', async () => {
    const { client, deliveryLibrary } = makeClient()
    registerHostedActionClient(async () => client)
    const tree = await DeliveryLibraryOrgPage(props(client, { path: ['selections', 'esl_1'] }))
    expect(findExpanded(tree, ofType(SelectionDetailView))).not.toBeNull()
    expect(findExpanded(tree, byTestId('price-preview'))).not.toBeNull()
    expect(findExpanded(tree, byTestId('preview-unpriced'))).not.toBeNull()
    expect(collectText(tree)).toContain(SHA)
    expect(collectText(tree)).toContain('Reservations × 12')
    await (await submit(tree, 'generate-selection-form', { projectName: '' })).toThrow(
      'NEXT_REDIRECT /x/delivery-library/selections/esl_1'
    )
    expect(deliveryLibrary.generateSelection).toHaveBeenCalledWith('org_1', 'esl_1', { authorUserId: 'usr_1' })
  })

  it('shows what was generated, including a change order, and no generate button', async () => {
    const changed: SelectionDto = { ...GENERATED.selection, changeOrderId: 'cho_1' }
    const { client } = makeClient({ deliveryLibrary: { getSelection: vi.fn(() => ok(changed)) as never } })
    const tree = await DeliveryLibraryOrgPage(props(client, { path: ['selections', 'esl_1'] }))
    expect(findExpanded(tree, byTestId('generate-selection-form'))).toBeNull()
    expect(findExpanded(tree, byTestId('generated-project-link'))?.props.href).toBe('/projects/prj_1')
    expect(findExpanded(tree, byTestId('generated-change-order'))).not.toBeNull()
    expect(collectText(tree)).toContain('Change order created')
    expect(collectText(tree)).toContain('REQ-1')
  })

  it('keeps the page usable when only the price preview fails', async () => {
    const { client } = makeClient({
      deliveryLibrary: { previewSelection: vi.fn(() => err('projects/billing-unavailable', 'Billing is down')) as never },
    })
    const tree = await DeliveryLibraryOrgPage(props(client, { path: ['selections', 'esl_1'] }))
    expect(findExpanded(tree, byTestId('preview-error'))).not.toBeNull()
    expect(findExpanded(tree, byTestId('generate-selection-form'))).not.toBeNull()
  })

  it('reports a generation failure on the selection page', async () => {
    const { client } = makeClient({
      deliveryLibrary: { generateSelection: vi.fn(() => err('projects/customers-billing-project-required', 'The engagement needs a Billing project.')) as never },
    })
    registerHostedActionClient(async () => client)
    const tree = await DeliveryLibraryOrgPage(props(client, { path: ['selections', 'esl_1'] }))
    await (await submit(tree, 'generate-selection-form')).toThrow(/error=The\+engagement\+needs\+a\+Billing\+project/)
  })
})
