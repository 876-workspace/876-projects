import { AI_MODEL_FAMILIES } from './identity.js'
import { AI_BRAND_MANIFEST } from './manifest.js'

export interface ParsedModelId {
  /** Exact reported ID, unchanged. */
  exactId: string
  /** Vendor key from an explicit prefix or a known family; null if unknown. */
  vendorKey: string | null
  /** Gateway or route prefixes (never the vendor), outermost first. */
  routes: string[]
  /** Model ID without routes, vendor, `:variant` and build. */
  baseModelId: string
  displayName: string
  variant: string | null
  build: string | null
  /** Manifest key of a known vendor logo, else null (UI uses initials). */
  logoKey: string | null
}

/** Prefixes that name a gateway or hosting route, not a model vendor. */
const ROUTE_KEYS = new Set([
  'openrouter',
  'opencode',
  'together',
  'togetherai',
  'fireworks',
  'groq',
  'litellm',
  'vercel',
  'bedrock',
  'azure',
  'vertex',
  'huggingface',
  'ollama',
  'replicate',
  'deepinfra',
  'cloudflare',
  'requesty',
])

const VENDOR_ALIASES: Record<string, string> = {
  'meta-llama': 'meta',
  'x-ai': 'xai',
  moonshotai: 'moonshot',
  mistralai: 'mistral',
  'z-ai': 'zai',
  'zai-org': 'zai',
  zhipu: 'zai',
  zhipuai: 'zai',
  qwen: 'qwen',
}

/** Organisation keys the catalog sources use for the same developer. */
const DEVELOPER_ALIASES: Record<string, string> = {
  bytedance: 'bytedance-seed',
  elorian: 'elorian-labs',
  'ibm-granite': 'ibm',
  qwen: 'alibaba',
}

/** One key per vendor, whichever spelling a gateway or catalog source uses. */
export function normalizeVendorKey(key: string): string {
  const lower = key.toLowerCase()
  const vendor = VENDOR_ALIASES[lower] ?? lower
  return DEVELOPER_ALIASES[vendor] ?? vendor
}

const titlePart = (part: string) =>
  part
    .split(/(?<=[a-z])(?=\d)/i)
    .map((p) => (/^\d/.test(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(' ')
    .replace(/(\d)([a-z])$/i, (_m, d: string, u: string) => d + u.toUpperCase())

function displayFrom(base: string): string {
  const parts = base.split('-').filter(Boolean)
  const merged: string[] = []
  for (const part of parts) {
    const prev = merged[merged.length - 1]
    // "5-5" is a dotted version split by a hyphen.
    if (
      /^\d$/.test(part) &&
      prev !== undefined &&
      /^\d(?:\.\d+)*$/.test(prev)
    ) {
      merged[merged.length - 1] = `${prev}.${part}`
    } else merged.push(part)
  }
  return merged.map(titlePart).join(' ')
}

export function parseModelId(reported: string): ParsedModelId {
  const exactId = reported
  let rest = reported.trim()
  const colon = rest.indexOf(':')
  // A numeric suffix such as Bedrock's `-v1:0` is a revision, not a variant.
  const suffix = colon >= 0 ? rest.slice(colon + 1).toLowerCase() : ''
  let variant = /^[a-z]/.test(suffix) ? suffix : null
  if (colon >= 0) rest = rest.slice(0, colon)
  const segments = rest.split('/').filter(Boolean)
  const name = segments.pop() ?? ''
  const routes: string[] = []
  let vendorKey: string | null = null
  for (const raw of segments) {
    const key = raw.toLowerCase()
    if (vendorKey === null && ROUTE_KEYS.has(key)) routes.push(key)
    else if (vendorKey === null) vendorKey = VENDOR_ALIASES[key] ?? key
  }
  // Build: trailing 4- or 8-digit segment after at least one name segment.
  const nameParts = name.toLowerCase().split('-')
  if (variant === null && nameParts.length > 1 && nameParts.at(-1) === 'free') {
    nameParts.pop()
    variant = 'free'
  }
  let build: string | null = null
  if (nameParts.length > 1 && /^(?:\d{4}|\d{8})$/.test(nameParts.at(-1)!)) {
    build = nameParts.pop()!
  }
  const baseModelId = nameParts.join('-')
  if (vendorKey === null) {
    const family = AI_MODEL_FAMILIES.find((f) => f.pattern.test(baseModelId))
    vendorKey = family?.providerKey ?? null
  }
  const logoKey =
    vendorKey && AI_BRAND_MANIFEST[`providers/${vendorKey}`]
      ? `providers/${vendorKey}`
      : null
  return {
    exactId,
    vendorKey,
    routes,
    baseModelId,
    displayName: displayFrom(baseModelId),
    variant,
    build,
    logoKey,
  }
}
