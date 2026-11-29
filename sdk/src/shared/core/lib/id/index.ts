import type { EntityType } from '../../types/id.js'

/**
 * Entity type prefixes for ID generation.
 * Each entity has a unique, readable prefix.
 */
const ENTITY_PREFIXES: Record<EntityType, string> = {
  account: 'acc',
  address: 'adr',
  apiKey: '876_app_key',
  authorizationCode: 'auc',
  contact: 'cnt',
  currency: 'cur',
  customer: 'cus',
  department: 'dep',
  device: 'dev',
  email: 'eml',
  event: 'evt',
  feature: 'ftr',
  featureFlag: 'flg',
  featureFlagOverride: 'flo',
  group: 'grp',
  importJob: 'imj',
  importJobRow: 'imr',
  importTemplate: 'imt',
  invoice: 'inv',
  log: 'log',
  membership: 'mem',
  mobileNumber: 'mob',
  note: 'nte',
  notification: 'ntf',
  oauthGrant: 'oag',
  orgFeature: 'ofe',
  organization: 'org',
  permission: 'per',
  plan: 'pln',
  registeredApp: 'rap',
  record: 'rec',
  role: 'rol',
  session: 'ses',
  subscription: 'sub',
  team: 'tem',
  ticket: 'tkt',
  user: 'user',
  userFeature: 'ufe',
  userProfile: 'upr',
} as const

/**
 * Builds a `{prefix}_{32-character-uuid-without-dashes}` ID. Shared by this
 * module's own `generateId` and by app-local ID generators (Console,
 * Couriers) that own their own prefix maps for app-local entities.
 */
export function createPrefixedId(prefix: string): string {
  return `${prefix}_${uuidv7Hex()}`
}

// Monotonic UUIDv7 state: the last millisecond used and the 74 random bits
// (rand_a 12 bits, rand_b 62 bits split into 30 high + 32 low) issued with it.
let lastMs = -1
let randA = 0
let randBHigh = 0
let randBLow = 0

function reseed(): void {
  const words = new Uint32Array(3)
  crypto.getRandomValues(words)
  // Keep the top bit of rand_a clear so increments within one ms rarely overflow.
  randA = words[0]! & 0x7ff
  randBHigh = words[1]! & 0x3fffffff
  randBLow = words[2]!
}

/**
 * A UUIDv7 (RFC 9562) as 32 lowercase hex characters: 48-bit Unix ms,
 * version 7, variant 10. Monotonic within one process: when the clock has not
 * advanced, the 74 random bits are incremented so IDs sort in creation order.
 */
export function uuidv7Hex(): string {
  const now = Date.now()
  if (now > lastMs) {
    lastMs = now
    reseed()
  } else {
    randBLow = (randBLow + 1) >>> 0
    if (randBLow === 0) {
      randBHigh = (randBHigh + 1) & 0x3fffffff
      if (randBHigh === 0) {
        randA = (randA + 1) & 0xfff
        if (randA === 0) {
          // Counter exhausted within this ms: borrow the next millisecond.
          lastMs += 1
          reseed()
        }
      }
    }
  }

  const ms = lastMs.toString(16).padStart(12, '0')
  const a = (0x7000 | randA).toString(16).padStart(4, '0')
  const bHigh = ((0x80000000 | randBHigh) >>> 0).toString(16).padStart(8, '0')
  const bLow = randBLow.toString(16).padStart(8, '0')
  return `${ms}${a}${bHigh}${bLow}`
}

/**
 * Generates a unique identifier for the specified entity type.
 *
 * @throws {Error} If the entity type is not recognized
 * @example generateId("user") // 'user_a1b2c3d4e5f6...'
 */
export function generateId(entityType: EntityType): string {
  const prefix = ENTITY_PREFIXES[entityType]

  if (!prefix) {
    throw new Error(
      `Unknown entity type: ${entityType}. Valid types are: ${Object.keys(ENTITY_PREFIXES).join(', ')}`
    )
  }

  return createPrefixedId(prefix)
}

/**
 * Generates a deterministic app ID based on the app slug.
 *
 * Format: app_{slug}
 *
 * @param slug - The app slug (e.g., 'inventory', 'courier')
 * @returns A deterministic app ID (e.g., 'app_inventory', 'app_courier')
 *
 * @example
 * ```typescript
 * import { generateAppId } from "lib/id";
 *
 * const inventoryId = generateAppId("inventory");  // 'app_inventory'
 * const courierId = generateAppId("courier");       // 'app_courier'
 * const dashboardId = generateAppId("dashboard");   // 'app_dashboard'
 * ```
 */
export function generateAppId(slug: string): string {
  if (!slug || typeof slug !== 'string') {
    throw new Error('App slug must be a non-empty string')
  }

  // Normalize slug to lowercase and replace any non-alphanumeric characters with underscores
  const normalizedSlug = slug
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_')
    .replace(/_+/g, '_') // Collapse multiple underscores
    .replace(/^_|_$/g, '') // Remove leading/trailing underscores

  return `app_${normalizedSlug}`
}

/**
 * Gets the prefix for a given entity type.
 *
 * @param entityType - The type of entity
 * @returns The prefix for that entity type
 *
 * @example
 * ```typescript
 * const prefix = getEntityPrefix("user"); // 'user'
 * ```
 */
export function getEntityPrefix(entityType: EntityType): string {
  const prefix = ENTITY_PREFIXES[entityType]

  if (!prefix) {
    throw new Error(`Unknown entity type: ${entityType}`)
  }

  return prefix
}

/**
 * List of all supported entity types.
 */
export const SUPPORTED_ENTITIES = Object.keys(ENTITY_PREFIXES) as EntityType[]
