import { createHash } from 'node:crypto'

import { convertedBlueprints, type SeedRequirement } from './seed-data.js'

export type SeedCapability = {
  key: string
  name: string
  description: string
  kind: 'base' | 'addon' | 'integration'
  requirements: SeedRequirement[]
  effortMinHours: number
  effortMaxHours: number
  integrationTarget?: { name: string; setup: string; access: string }
  /** Delivery Library paths linked as starters when the library can pin them. */
  libraryPaths?: string[]
}
export type SeedOffering = {
  key: string
  name: string
  description: string
  kind: 'website' | 'application'
  capabilities: SeedCapability[]
}

const requirement = (
  title: string,
  summary: string,
  acceptanceCriteria: string[],
  priority: SeedRequirement['priority'] = 'medium',
  exclusions: string[] = [],
): SeedRequirement => ({ title, summary, acceptanceCriteria, priority, exclusions })

const libraryPaths = (item: {
  stack: string
  starter: string
  skills: readonly string[]
  components: readonly string[]
  quality: readonly string[]
}): string[] => [
  `stacks/${item.stack}.yaml`,
  `starters/${item.starter}/starter.yaml`,
  ...item.skills.map((key) => `skills/${key}/SKILL.md`),
  ...item.components.map((key) => `components/${key}.yaml`),
  ...item.quality.map((key) => `quality/${key}.md`),
]

const restaurant = convertedBlueprints.restaurant
const store = convertedBlueprints.store

/** Initial editable catalog; it contains no prices or Billing identifiers. */
export const catalogSeed: SeedOffering[] = [
  {
    key: 'restaurant',
    name: 'Restaurant site',
    kind: 'website',
    description:
      'Editorial hospitality website with a staff-managed menu, venue hours and locations, and local SEO.',
    capabilities: [
      {
        key: 'menu',
        name: 'Menu, venues and staff CMS',
        description:
          'Staff-managed menus with dietary tags, venue hours and locations, and an editorial workspace.',
        kind: 'base',
        requirements: restaurant.base as SeedRequirement[],
        effortMinHours: 40,
        effortMaxHours: 80,
        libraryPaths: libraryPaths(restaurant.library),
      },
      {
        key: 'reservations',
        name: 'Reservations and check-in',
        description: 'Let guests reserve a table and let staff check guests in on arrival.',
        kind: 'addon',
        requirements: [
          ...(restaurant.reservations as SeedRequirement[]),
          requirement(
            'Record guest check-in against reservations',
            'Let host staff mark a reservation as arrived, seated or no-show from a mobile-friendly screen.',
            [
              'Host staff can find today\'s reservations and mark each as arrived, seated or no-show.',
              'Check-in changes are visible to every signed-in staff member without a page reload.',
              'Guests are never shown other guests\' reservation details.',
            ],
            'medium',
            ['Table-floor layout management and kitchen ticketing'],
          ),
        ],
        effortMinHours: 24,
        effortMaxHours: 48,
      },
      {
        key: 'preorder',
        name: 'Online pre-ordering',
        description: 'Accept advance food orders online for pickup at a chosen time.',
        kind: 'addon',
        requirements: [
          requirement(
            'Let guests place an advance pickup order',
            'Guests choose menu items, a pickup location and a pickup time, then submit the order for staff to prepare.',
            [
              'Guests can add menu items to an order, choose a pickup time and submit it with contact details.',
              'Orders outside service hours or beyond the configured capacity are rejected with a clear message.',
              'Guests receive a confirmation email with the order summary.',
            ],
            'high',
            ['Delivery courier dispatch and live POS inventory sync'],
          ),
          requirement(
            'Review and fulfil pre-orders as staff',
            'Staff see incoming pre-orders per location, accept or decline them and mark them ready.',
            [
              'Staff can list pre-orders by pickup time and location and change each order status.',
              'Declining an order sends the guest an explanation email.',
            ],
            'medium',
          ),
        ],
        effortMinHours: 24,
        effortMaxHours: 48,
      },
      {
        key: 'events',
        name: 'Private events inquiry',
        description: 'Collect private event and catering inquiries with spam protection.',
        kind: 'addon',
        requirements: restaurant.events as SeedRequirement[],
        effortMinHours: 8,
        effortMaxHours: 16,
      },
    ],
  },
  {
    key: 'store',
    name: 'E-commerce store',
    kind: 'application',
    description: 'A responsive storefront with a product catalog, cart and online checkout.',
    capabilities: [
      {
        key: 'storefront',
        name: 'Product storefront and CMS',
        description: 'Product catalog, storefront content management, SEO and accessibility.',
        kind: 'base',
        requirements: store.base as SeedRequirement[],
        effortMinHours: 40,
        effortMaxHours: 80,
        libraryPaths: libraryPaths(store.library),
      },
      {
        key: 'checkout',
        name: 'Cart, checkout and order notifications',
        description: 'Cart, hosted payment checkout and order notification emails.',
        kind: 'addon',
        requirements: store.checkout as SeedRequirement[],
        effortMinHours: 32,
        effortMaxHours: 64,
      },
      {
        key: 'accounts',
        name: 'Customer accounts',
        description: 'Customer sign-in and order history.',
        kind: 'addon',
        requirements: store.accounts as SeedRequirement[],
        effortMinHours: 16,
        effortMaxHours: 32,
      },
    ],
  },
  {
    key: 'personal',
    name: 'Personal site',
    kind: 'website',
    description: 'A small informational site for an individual.',
    capabilities: [
      {
        key: 'information',
        name: 'Personal information site',
        description: 'Publish a profile, contact details and selected work.',
        kind: 'base',
        requirements: [
          requirement(
            'Publish a profile, selected work and contact details',
            'A single responsive site presenting the person, a short list of work and a contact method.',
            [
              'Visitors can read the profile and selected work on mobile and desktop.',
              'Visitors can contact the owner through a spam-protected form or a published address.',
              'Pages have titles, descriptions and meet WCAG AA contrast.',
            ],
            'medium',
            ['Blog engines, member areas and e-commerce'],
          ),
        ],
        effortMinHours: 8,
        effortMaxHours: 16,
      },
    ],
  },
  {
    key: 'repair-shop',
    name: 'Repair-shop site',
    kind: 'website',
    description: 'A service site for a repair shop with a way to request repairs.',
    capabilities: [
      {
        key: 'services',
        name: 'Repair services and contact',
        description: 'Publish repair services, opening hours, location and contact details.',
        kind: 'base',
        requirements: [
          requirement(
            'Publish services, hours, location and contact details',
            'Pages listing the repairs offered, typical turnaround, opening hours, address and contact methods.',
            [
              'Visitors can find each repair service with its description and typical turnaround.',
              'Opening hours and the shop address are visible on every page footer.',
              'Local business structured data is published.',
            ],
            'high',
          ),
        ],
        effortMinHours: 12,
        effortMaxHours: 24,
      },
      {
        key: 'repair-request',
        name: 'Repair request',
        description: 'Collect repair requests from customers with device details.',
        kind: 'addon',
        requirements: [
          requirement(
            'Collect a repair request with device details',
            'A form capturing the device, the fault, contact details and a preferred drop-off time, emailed to the shop.',
            [
              'Customers can submit the device, fault description, contact details and preferred drop-off time.',
              'Submissions are validated on the server and protected from spam.',
              'The shop and the customer both receive an email copy of the request.',
            ],
            'medium',
            ['Online payment and repair status tracking portals'],
          ),
        ],
        effortMinHours: 8,
        effortMaxHours: 16,
      },
    ],
  },
]

/**
 * Shared by every offering. The target application is data set in the catalog
 * editor; nothing here names a specific Efesto application.
 */
export const integrationSeed: SeedCapability = {
  key: 'application-integration',
  name: 'Efesto application integration',
  description: 'Connect the client to one of Efesto\'s own applications.',
  kind: 'integration',
  requirements: [
    requirement(
      'Connect the client to the chosen Efesto application',
      'Configure and verify the agreed connection between the client site and the selected application.',
      [
        'The agreed application connection is configured and verified with the client.',
        'Credentials for the connection are stored as secrets and never in the client repository.',
      ],
      'medium',
    ),
  ],
  effortMinHours: 8,
  effortMaxHours: 24,
  integrationTarget: {
    name: 'Set the Efesto application when this capability is priced',
    setup: 'Describe the setup the application needs before it can be connected.',
    access: 'Describe the access the client must grant for the connection.',
  },
}

type SeedRow = Record<string, unknown> & { id: string; tenantId: string }
type SeedDelegate = {
  upsert(args: {
    where: { id: string }
    create: SeedRow
    update: Record<string, never>
  }): Promise<unknown>
}
export type CatalogSeedStore = {
  offering: SeedDelegate
  capability: SeedDelegate
  capabilityStarter: SeedDelegate
}

export type CatalogSeedPin = { commitSha: string }
export type CatalogSeedOptions = {
  /** Pins a Delivery Library path; paths it cannot pin are not linked. */
  pinLibraryPath?: (path: string) => CatalogSeedPin | null
}

export function seedId(tenantId: string, key: string, prefix: string): string {
  return `${prefix}_${createHash('sha256').update(JSON.stringify([tenantId, key])).digest('hex').slice(0, 32)}`
}

/** Insert missing defaults without overwriting later catalog edits. */
export async function seedCatalog(
  store: CatalogSeedStore,
  tenantId: string,
  options: CatalogSeedOptions = {},
): Promise<void> {
  if (!tenantId.trim()) throw new Error('tenantId is required')
  const now = BigInt(Math.floor(Date.now() / 1000))

  const insertCapability = async (
    entry: SeedCapability,
    offeringId: string | null,
    key: string,
  ): Promise<string> => {
    const id = seedId(tenantId, key, 'cap')
    const { libraryPaths: paths, integrationTarget, ...withKey } = entry
    const fields: Omit<typeof withKey, 'key'> & { key?: string } = withKey
    delete fields.key
    await store.capability.upsert({
      where: { id },
      create: {
        id,
        tenantId,
        offeringId,
        ...fields,
        integrationTarget: integrationTarget ?? null,
        createdAt: now,
        updatedAt: now,
      },
      update: {},
    })
    for (const path of paths ?? []) {
      const pin = options.pinLibraryPath?.(path)
      if (!pin) continue
      const starterId = seedId(tenantId, `${key}:${path}`, 'cst')
      await store.capabilityStarter.upsert({
        where: { id: starterId },
        create: {
          id: starterId,
          tenantId,
          capabilityId: id,
          path,
          commitSha: pin.commitSha,
          createdAt: now,
        },
        update: {},
      })
    }
    return id
  }

  for (const offering of catalogSeed) {
    const id = seedId(tenantId, offering.key, 'off')
    const base = offering.capabilities.find((item) => item.kind === 'base')
    if (!base) throw new Error(`Missing base capability for ${offering.key}`)
    const baseCapabilityId = seedId(tenantId, `${offering.key}/${base.key}`, 'cap')
    await store.offering.upsert({
      where: { id },
      create: {
        id,
        tenantId,
        name: offering.name,
        kind: offering.kind,
        description: offering.description,
        baseCapabilityId,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      },
      update: {},
    })
    for (const entry of offering.capabilities) {
      await insertCapability(entry, id, `${offering.key}/${entry.key}`)
    }
  }
  await insertCapability(integrationSeed, null, integrationSeed.key)
}
