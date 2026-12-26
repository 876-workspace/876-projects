import { Prisma } from '../../db/generated/prisma/client.js'
import { resolveHarnessKey } from '@876/projects/shared/ai-branding/index'
import type {
  AiCatalogFamilyPathNode,
  AiCatalogMatchField,
  AiCatalogSearchCapability,
} from '@876/projects/contracts'

import type { CatalogSearchCursor } from './ai-catalog.schemas.js'
import type {
  AiProviderRow,
  CatalogSearchModelRow,
} from './ai-catalog.serializers.js'
import { db } from './ai-catalog.transaction-repository.js'

export type SearchCatalogModelsInput = {
  tenantId: string
  since30d: bigint
  terms: string[]
  normalized: string
  developer?: string
  family?: string
  capabilities?: AiCatalogSearchCapability[]
  lifecycle?: string
  harness?: string
  /** Only these models. */
  ids?: readonly string[]
  limit: number
  cursor?: CatalogSearchCursor | null
}

type RawCatalogSearchRow = {
  id: string
  key: string
  name: string
  provider_key: string
  icon_key: string | null
  aliases: string[] | null
  family_key: string | null
  family_name: string | null
  description: string | null
  knowledge_cutoff: string | null
  open_weights: boolean | null
  last_updated_at: bigint | number | string | null
  upstream_model_id: string | null
  developer_org_key: string | null
  developer_name: string | null
  developer_logo_key: string | null
  lifecycle: string | null
  record_class: string | null
  verification_status: string | null
  capabilities: unknown
  context_window: number | null
  max_output_tokens: number | null
  released_at: bigint | number | string | null
  deprecated_at: bigint | number | string | null
  documentation_url: string | null
  source_key: string | null
  first_seen_at: bigint | number | string | null
  last_seen_at: bigint | number | string | null
  last_verified_at: bigint | number | string | null
  metadata: unknown
  created_at: bigint | number | string
  updated_at: bigint | number | string
  family_path: unknown
  matched_on: string
  match_rank: number
  usage_30d: number | bigint
  installed: boolean
  deprecated: boolean
}

function toBigInt(value: bigint | number | string): bigint {
  return typeof value === 'bigint' ? value : BigInt(value)
}

function toNullableBigInt(
  value: bigint | number | string | null | undefined
): bigint | null {
  if (value === null || value === undefined) return null
  return toBigInt(value)
}

function parseFamilyPath(raw: unknown): AiCatalogFamilyPathNode[] {
  const parsed =
    typeof raw === 'string'
      ? (() => {
          try {
            return JSON.parse(raw) as unknown
          } catch {
            return []
          }
        })()
      : raw
  if (!Array.isArray(parsed)) return []
  const nodes: AiCatalogFamilyPathNode[] = []
  for (const entry of parsed) {
    if (
      entry &&
      typeof entry === 'object' &&
      typeof (entry as { key?: unknown }).key === 'string' &&
      typeof (entry as { name?: unknown }).name === 'string'
    ) {
      nodes.push({
        key: (entry as { key: string }).key,
        name: (entry as { name: string }).name,
      })
    }
  }
  return nodes
}

function normalizeMatchField(raw: string): AiCatalogMatchField {
  switch (raw) {
    case 'key':
    case 'name':
    case 'alias':
    case 'family':
    case 'developer':
      return raw
    default:
      return 'key'
  }
}

function capabilityClause(capability: AiCatalogSearchCapability): Prisma.Sql {
  switch (capability) {
    case 'tools':
      return Prisma.sql`(m.capabilities->>'toolCall') = 'true'`
    case 'reasoning':
      return Prisma.sql`(m.capabilities->>'reasoning') = 'true'`
    case 'image-input':
      return Prisma.sql`(m.capabilities->>'inputImage') = 'true'`
    case 'open-weights':
      return Prisma.sql`m.open_weights = true`
    case 'text-output':
      return Prisma.sql`(m.capabilities->>'outputText') = 'true'`
  }
}

export async function searchCatalogModels(
  input: SearchCatalogModelsInput
): Promise<CatalogSearchModelRow[]> {
  const limit = Math.max(1, input.limit)
  const filters: Prisma.Sql[] = [Prisma.sql`TRUE`]

  if (input.ids) {
    filters.push(Prisma.sql`m.id = ANY(${[...input.ids]}::text[])`)
  }
  if (input.developer) {
    filters.push(Prisma.sql`m.developer_org_key = ${input.developer}`)
  }
  if (input.family) {
    filters.push(
      Prisma.sql`(m.family_key = ${input.family} OR ${input.family} = ANY(COALESCE(ft.ancestor_keys, ARRAY[]::text[])))`
    )
  }
  if (input.lifecycle) {
    filters.push(Prisma.sql`m.lifecycle = ${input.lifecycle}`)
  }
  if (input.harness) {
    const canonicalHarness = resolveHarnessKey(input.harness)
    const harnessKeys =
      canonicalHarness !== input.harness
        ? [input.harness, canonicalHarness]
        : [input.harness]
    filters.push(
      Prisma.sql`EXISTS (
        SELECT 1
        FROM projects_ai_harness_models hm
        WHERE hm.model_key = m.key
          AND hm.harness_key = ANY(${harnessKeys}::text[])
      )`
    )
  }
  if (input.capabilities && input.capabilities.length > 0) {
    for (const capability of input.capabilities) {
      filters.push(capabilityClause(capability))
    }
  }

  const terms = input.terms
  const normalized = input.normalized

  let textPredicate: Prisma.Sql = Prisma.sql`TRUE`
  if (terms.length > 0) {
    const termPredicates = terms.map(
      (term) => Prisma.sql`(
        strpos(c.norm_key, ${term}) > 0
        OR strpos(c.norm_name, ${term}) > 0
        OR EXISTS (
          SELECT 1
          FROM unnest(c.all_aliases) AS al
          WHERE strpos(regexp_replace(lower(al), '[._[:space:]]+', '-', 'g'), ${term}) > 0
        )
        OR EXISTS (
          SELECT 1
          FROM unnest(c.family_search_texts) AS ft_txt
          WHERE strpos(regexp_replace(lower(ft_txt), '[._[:space:]]+', '-', 'g'), ${term}) > 0
        )
        OR strpos(c.norm_dev_key, ${term}) > 0
        OR strpos(c.norm_dev_name, ${term}) > 0
      )`
    )
    textPredicate = Prisma.sql`(
      strpos(c.norm_key, ${normalized}) > 0
      OR (${Prisma.join(termPredicates, ' AND ')})
    )`
  }

  const matchRankSql =
    normalized.length > 0
      ? Prisma.sql`CASE
          WHEN c.norm_key = ${normalized} THEN 0
          WHEN strpos(c.norm_key, ${normalized}) = 1 THEN 1
          ELSE 2
        END`
      : Prisma.sql`2`

  const matchedOnSql =
    terms.length > 0
      ? Prisma.sql`CASE
          WHEN strpos(c.norm_key, ${normalized}) > 0
            OR EXISTS (SELECT 1 FROM unnest(${terms}::text[]) AS t WHERE strpos(c.norm_key, t) > 0)
            THEN 'key'
          WHEN EXISTS (SELECT 1 FROM unnest(${terms}::text[]) AS t WHERE strpos(c.norm_name, t) > 0)
            THEN 'name'
          WHEN EXISTS (
            SELECT 1
            FROM unnest(${terms}::text[]) AS t
            CROSS JOIN unnest(c.all_aliases) AS al
            WHERE strpos(regexp_replace(lower(al), '[._[:space:]]+', '-', 'g'), t) > 0
          )
            THEN 'alias'
          WHEN EXISTS (
            SELECT 1
            FROM unnest(${terms}::text[]) AS t
            CROSS JOIN unnest(c.family_search_texts) AS ft_txt
            WHERE strpos(regexp_replace(lower(ft_txt), '[._[:space:]]+', '-', 'g'), t) > 0
          )
            THEN 'family'
          ELSE 'developer'
        END`
      : Prisma.sql`'key'`

  const cursorFilter = input.cursor
    ? Prisma.sql`AND (
        s.sort_deprecated,
        s.sort_usage,
        s.sort_installed,
        s.sort_match_rank,
        s.sort_released_null,
        s.sort_released_desc,
        s.key
      ) > (
        ${input.cursor.deprecated ? 1 : 0}::int,
        ${-input.cursor.usage30d}::int,
        ${input.cursor.installed ? 0 : 1}::int,
        ${input.cursor.matchRank}::int,
        ${input.cursor.releasedAt === null ? 1 : 0}::int,
        ${input.cursor.releasedAt === null ? 0n : -BigInt(input.cursor.releasedAt)}::bigint,
        ${input.cursor.key}::text
      )`
    : Prisma.empty

  const rows = await db().$queryRaw<RawCatalogSearchRow[]>(Prisma.sql`
    WITH RECURSIVE family_tree AS (
      SELECT
        f.key,
        f.name,
        f.parent_key,
        ARRAY[f.key]::text[] AS ancestor_keys,
        jsonb_build_array(jsonb_build_object('key', f.key, 'name', f.name)) AS family_path,
        ARRAY[f.key, f.name]::text[] AS family_search_texts,
        1 AS depth
      FROM projects_ai_model_families f
      WHERE f.parent_key IS NULL
        OR NOT EXISTS (
          SELECT 1
          FROM projects_ai_model_families p
          WHERE p.key = f.parent_key
        )
      UNION ALL
      SELECT
        c.key,
        c.name,
        c.parent_key,
        ft.ancestor_keys || c.key,
        ft.family_path || jsonb_build_array(jsonb_build_object('key', c.key, 'name', c.name)),
        ft.family_search_texts || ARRAY[c.key, c.name]::text[],
        ft.depth + 1
      FROM projects_ai_model_families c
      JOIN family_tree ft ON c.parent_key = ft.key
      WHERE NOT (c.key = ANY(ft.ancestor_keys))
        AND ft.depth < 10
    ),
    usage_30d AS (
      SELECT
        e.canonical_model_key AS model_key,
        COUNT(*)::int AS usage_count
      FROM projects_executions e
      WHERE e.tenant_id = ${input.tenantId}
        AND e.canonical_model_key IS NOT NULL
        AND e.created_at >= ${input.since30d}
      GROUP BY e.canonical_model_key
    ),
    installed_models AS (
      SELECT DISTINCT hm.model_key
      FROM projects_ai_harness_models hm
      JOIN projects_account_instances ai
        ON ai.harness_key = hm.harness_key
      WHERE ai.tenant_id = ${input.tenantId}
    ),
    candidates AS (
      SELECT
        m.id,
        m.key,
        m.name,
        m.provider_key,
        m.icon_key,
        m.aliases,
        m.family_key,
        ft.name AS family_name,
        m.description,
        m.knowledge_cutoff,
        m.open_weights,
        m.last_updated_at,
        m.upstream_model_id,
        m.developer_org_key,
        o.name AS developer_name,
        o.logo_key AS developer_logo_key,
        m.lifecycle,
        m.record_class,
        m.verification_status,
        m.capabilities,
        m.context_window,
        m.max_output_tokens,
        m.released_at,
        m.deprecated_at,
        m.documentation_url,
        m.source_key,
        m.first_seen_at,
        m.last_seen_at,
        m.last_verified_at,
        m.metadata,
        m.created_at,
        m.updated_at,
        COALESCE(ft.family_path, '[]'::jsonb) AS family_path,
        COALESCE(ft.family_search_texts, ARRAY[]::text[]) AS family_search_texts,
        regexp_replace(lower(m.key), '[._[:space:]]+', '-', 'g') AS norm_key,
        regexp_replace(lower(m.name), '[._[:space:]]+', '-', 'g') AS norm_name,
        regexp_replace(lower(COALESCE(m.developer_org_key, '')), '[._[:space:]]+', '-', 'g') AS norm_dev_key,
        regexp_replace(lower(COALESCE(o.name, '')), '[._[:space:]]+', '-', 'g') AS norm_dev_name,
        COALESCE(m.aliases, ARRAY[]::text[]) || COALESCE(
          (
            SELECT array_agg(a.alias)
            FROM projects_ai_model_aliases a
            WHERE a.model_key = m.key
              AND (a.tenant_id IS NULL OR a.tenant_id = ${input.tenantId})
          ),
          ARRAY[]::text[]
        ) AS all_aliases,
        COALESCE(u.usage_count, 0)::int AS usage_30d,
        (im.model_key IS NOT NULL) AS installed,
        (m.lifecycle IN ('deprecated', 'retired') OR m.deprecated_at IS NOT NULL) AS deprecated
      FROM projects_ai_models m
      LEFT JOIN family_tree ft ON ft.key = m.family_key
      LEFT JOIN projects_ai_organizations o ON o.key = m.developer_org_key
      LEFT JOIN usage_30d u ON u.model_key = m.key
      LEFT JOIN installed_models im ON im.model_key = m.key
      WHERE ${Prisma.join(filters, ' AND ')}
    ),
    scored AS (
      SELECT
        c.*,
        (${matchRankSql})::int AS match_rank,
        (${matchedOnSql})::text AS matched_on,
        CASE WHEN c.deprecated THEN 1 ELSE 0 END AS sort_deprecated,
        (-c.usage_30d)::int AS sort_usage,
        CASE WHEN c.installed THEN 0 ELSE 1 END AS sort_installed,
        (${matchRankSql})::int AS sort_match_rank,
        CASE WHEN c.released_at IS NULL THEN 1 ELSE 0 END AS sort_released_null,
        COALESCE(-c.released_at, 0::bigint) AS sort_released_desc
      FROM candidates c
      WHERE ${textPredicate}
    )
    SELECT
      s.id,
      s.key,
      s.name,
      s.provider_key,
      s.icon_key,
      s.aliases,
      s.family_key,
      s.family_name,
      s.description,
      s.knowledge_cutoff,
      s.open_weights,
      s.last_updated_at,
      s.upstream_model_id,
      s.developer_org_key,
      s.developer_name,
      s.developer_logo_key,
      s.lifecycle,
      s.record_class,
      s.verification_status,
      s.capabilities,
      s.context_window,
      s.max_output_tokens,
      s.released_at,
      s.deprecated_at,
      s.documentation_url,
      s.source_key,
      s.first_seen_at,
      s.last_seen_at,
      s.last_verified_at,
      s.metadata,
      s.created_at,
      s.updated_at,
      s.family_path,
      s.matched_on,
      s.match_rank,
      s.usage_30d,
      s.installed,
      s.deprecated
    FROM scored s
    WHERE TRUE
      ${cursorFilter}
    ORDER BY
      s.sort_deprecated ASC,
      s.sort_usage ASC,
      s.sort_installed ASC,
      s.sort_match_rank ASC,
      s.sort_released_null ASC,
      s.sort_released_desc ASC,
      s.key ASC
    LIMIT ${limit + 1}
  `)

  return rows.map((row) => ({
    id: row.id,
    key: row.key,
    name: row.name,
    providerKey: row.provider_key,
    iconKey: row.icon_key,
    aliases: row.aliases ?? [],
    familyKey: row.family_key,
    familyRecord: row.family_name ? { name: row.family_name } : null,
    description: row.description,
    knowledgeCutoff: row.knowledge_cutoff,
    openWeights: row.open_weights,
    lastUpdatedAt: toNullableBigInt(row.last_updated_at),
    upstreamModelId: row.upstream_model_id,
    developerOrgKey: row.developer_org_key,
    developerName: row.developer_name,
    developerLogoKey: row.developer_logo_key,
    lifecycle: row.lifecycle,
    recordClass: row.record_class,
    verificationStatus: row.verification_status,
    capabilities: row.capabilities,
    contextWindow: row.context_window,
    maxOutputTokens: row.max_output_tokens,
    releasedAt: toNullableBigInt(row.released_at),
    deprecatedAt: toNullableBigInt(row.deprecated_at),
    documentationUrl: row.documentation_url,
    sourceKey: row.source_key,
    firstSeenAt: toNullableBigInt(row.first_seen_at),
    lastSeenAt: toNullableBigInt(row.last_seen_at),
    lastVerifiedAt: toNullableBigInt(row.last_verified_at),
    metadata: row.metadata,
    createdAt: toBigInt(row.created_at),
    updatedAt: toBigInt(row.updated_at),
    familyPath: parseFamilyPath(row.family_path),
    matchedOn: normalizeMatchField(row.matched_on),
    matchRank: Number(row.match_rank),
    usage30d: Number(row.usage_30d),
    installed: Boolean(row.installed),
    deprecated: Boolean(row.deprecated),
  }))
}

export type CatalogFamilySummaryRow = {
  key: string
  name: string
  developerOrgKey: string | null
  parentKey: string | null
  sourceKey: string | null
  modelCount: number
  childCount: number
}

export type CatalogFamilyDetailRow = {
  family: CatalogFamilySummaryRow
  path: AiCatalogFamilyPathNode[]
  children: CatalogFamilySummaryRow[]
}

export type CatalogDeveloperSummaryRow = {
  key: string
  name: string
  logoKey: string | null
  modelCount: number
  familyCount: number
  usage30d: number
}

export async function listModelFamilies(
  filters: { developer?: string; parent?: string } = {}
): Promise<CatalogFamilySummaryRow[]> {
  const rows = await db().aiModelFamily.findMany({
    where: {
      ...(filters.developer ? { developerOrgKey: filters.developer } : {}),
      ...(filters.parent ? { parentKey: filters.parent } : {}),
    },
    select: {
      key: true,
      name: true,
      developerOrgKey: true,
      parentKey: true,
      sourceKey: true,
      _count: { select: { models: true, children: true } },
    },
    orderBy: [{ name: 'asc' }, { key: 'asc' }],
  })
  return rows.map((row) => ({
    key: row.key,
    name: row.name,
    developerOrgKey: row.developerOrgKey,
    parentKey: row.parentKey,
    sourceKey: row.sourceKey,
    modelCount: row._count.models,
    childCount: row._count.children,
  }))
}

export async function findModelFamilyDetail(
  key: string
): Promise<CatalogFamilyDetailRow | null> {
  const family = await db().aiModelFamily.findUnique({
    where: { key },
    select: {
      key: true,
      name: true,
      developerOrgKey: true,
      parentKey: true,
      sourceKey: true,
      _count: { select: { models: true, children: true } },
    },
  })
  if (!family) return null

  const [ancestorRows, childRows] = await Promise.all([
    family.parentKey
      ? db().$queryRaw<Array<{ key: string; name: string; depth: number }>>(
          Prisma.sql`
            WITH RECURSIVE ancestors AS (
              SELECT
                f.key,
                f.name,
                f.parent_key,
                1 AS depth,
                ARRAY[f.key]::text[] AS seen
              FROM projects_ai_model_families f
              WHERE f.key = ${family.parentKey}
              UNION ALL
              SELECT
                p.key,
                p.name,
                p.parent_key,
                a.depth + 1,
                a.seen || p.key
              FROM projects_ai_model_families p
              JOIN ancestors a ON p.key = a.parent_key
              WHERE NOT (p.key = ANY(a.seen))
                AND a.depth < 10
            )
            SELECT key, name, depth
            FROM ancestors
            ORDER BY depth DESC
          `
        )
      : Promise.resolve([]),
    db().aiModelFamily.findMany({
      where: { parentKey: key },
      select: {
        key: true,
        name: true,
        developerOrgKey: true,
        parentKey: true,
        sourceKey: true,
        _count: { select: { models: true, children: true } },
      },
      orderBy: [{ name: 'asc' }, { key: 'asc' }],
    }),
  ])

  return {
    family: {
      key: family.key,
      name: family.name,
      developerOrgKey: family.developerOrgKey,
      parentKey: family.parentKey,
      sourceKey: family.sourceKey,
      modelCount: family._count.models,
      childCount: family._count.children,
    },
    path: ancestorRows.map((row) => ({ key: row.key, name: row.name })),
    children: childRows.map((row) => ({
      key: row.key,
      name: row.name,
      developerOrgKey: row.developerOrgKey,
      parentKey: row.parentKey,
      sourceKey: row.sourceKey,
      modelCount: row._count.models,
      childCount: row._count.children,
    })),
  }
}

export async function listDevelopers(
  tenantId: string,
  since30d: bigint
): Promise<CatalogDeveloperSummaryRow[]> {
  const rows = await db().$queryRaw<
    Array<{
      key: string
      name: string
      logo_key: string | null
      model_count: number | bigint
      family_count: number | bigint
      usage_30d: number | bigint
    }>
  >(Prisma.sql`
    WITH usage_by_developer AS (
      SELECT
        m.developer_org_key AS org_key,
        COUNT(*)::int AS usage_30d
      FROM projects_executions e
      JOIN projects_ai_models m ON m.key = e.canonical_model_key
      WHERE e.tenant_id = ${tenantId}
        AND e.created_at >= ${since30d}
        AND m.developer_org_key IS NOT NULL
      GROUP BY m.developer_org_key
    ),
    model_counts AS (
      SELECT
        m.developer_org_key AS org_key,
        COUNT(*)::int AS model_count
      FROM projects_ai_models m
      WHERE m.developer_org_key IS NOT NULL
      GROUP BY m.developer_org_key
    ),
    family_counts AS (
      SELECT
        f.developer_org_key AS org_key,
        COUNT(*)::int AS family_count
      FROM projects_ai_model_families f
      WHERE f.developer_org_key IS NOT NULL
      GROUP BY f.developer_org_key
    )
    SELECT
      o.key,
      o.name,
      o.logo_key,
      mc.model_count,
      COALESCE(fc.family_count, 0)::int AS family_count,
      COALESCE(u.usage_30d, 0)::int AS usage_30d
    FROM projects_ai_organizations o
    JOIN model_counts mc ON mc.org_key = o.key
    LEFT JOIN family_counts fc ON fc.org_key = o.key
    LEFT JOIN usage_by_developer u ON u.org_key = o.key
    WHERE mc.model_count > 0
    ORDER BY COALESCE(u.usage_30d, 0) DESC, o.name ASC, o.key ASC
  `)

  return rows.map((row) => ({
    key: row.key,
    name: row.name,
    logoKey: row.logo_key,
    modelCount: Number(row.model_count),
    familyCount: Number(row.family_count),
    usage30d: Number(row.usage_30d),
  }))
}

export async function listProvidersByOrganization(
  organizationKey: string
): Promise<AiProviderRow[]> {
  const rows = await db().aiProvider.findMany({
    where: { organizationKey },
    orderBy: [{ name: 'asc' }, { key: 'asc' }],
  })
  return rows as AiProviderRow[]
}
