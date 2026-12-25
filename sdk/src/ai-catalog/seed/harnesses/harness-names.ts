import { CODING_AGENT_HARNESSES } from './coding-agents.js'
import { CONTROLLER_HARNESSES } from './controllers.js'
import { FIRST_PARTY_HARNESSES } from './first-party.js'
import {
  CATALOG_LAUNCH_IDS,
  HARNESS_LAUNCH_PROFILES,
  type LaunchHarnessId,
} from './launch-profiles.js'

/** Lower case, with spaces, underscores and other separators as hyphens. */
export function normalizeHarnessName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s_/]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

/**
 * Every name a launch harness claims: its launch id, catalog key, catalog
 * name and binary names. A name claimed by two harnesses is `ambiguous`.
 */
export function harnessNameClaims(): ReadonlyMap<
  string,
  LaunchHarnessId | 'ambiguous'
> {
  const claims = new Map<string, LaunchHarnessId | 'ambiguous'>()
  const claim = (name: string, id: LaunchHarnessId) => {
    const key = normalizeHarnessName(name)
    if (!key) return
    const existing = claims.get(key)
    if (!existing) claims.set(key, id)
    else if (existing !== id) claims.set(key, 'ambiguous')
  }
  for (const id of Object.keys(HARNESS_LAUNCH_PROFILES) as LaunchHarnessId[]) {
    claim(id, id)
    for (const binary of HARNESS_LAUNCH_PROFILES[id].binaries) claim(binary, id)
  }
  for (const [catalogKey, id] of Object.entries(CATALOG_LAUNCH_IDS))
    claim(catalogKey, id)
  for (const harness of [
    ...FIRST_PARTY_HARNESSES,
    ...CODING_AGENT_HARNESSES,
    ...CONTROLLER_HARNESSES,
  ]) {
    const id = CATALOG_LAUNCH_IDS[harness.key]
    if (id && harness.name) claim(harness.name, id)
  }
  return claims
}

const CLAIMS = harnessNameClaims()

/** Trailing words a client adds to a tool's name, as `codex-mcp-client`. */
const CLIENT_SUFFIXES = new Set(['mcp', 'client', 'server', 'app', 'desktop'])

/**
 * The launch id of a launch id, catalog key, catalog name, binary or MCP
 * client name, in any case and with any separators. Unknown or shared names
 * are undefined.
 */
export function launchHarnessId(name: string): LaunchHarnessId | undefined {
  const words = normalizeHarnessName(name).split('-').filter(Boolean)
  while (words.length > 1 && CLIENT_SUFFIXES.has(words.at(-1)!)) words.pop()
  const hit = CLAIMS.get(words.join('-'))
  return hit && hit !== 'ambiguous' ? hit : undefined
}

const CATALOG_KEYS = new Map<LaunchHarnessId, string>(
  Object.entries(CATALOG_LAUNCH_IDS).map(([key, id]) => [id, key])
)

/**
 * The stored name of a tool (D06): the catalog key of any name it is known
 * by, else the name as given in lower case.
 */
export function harnessCatalogKey(name: string): string {
  const id = launchHarnessId(name)
  return (id && CATALOG_KEYS.get(id)) ?? name.trim().toLowerCase()
}
