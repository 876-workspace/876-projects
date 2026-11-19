import Markdoc from '@markdoc/markdoc'
import type {
  Config,
  ConfigFunction,
  NodeType,
  Schema,
  SchemaAttribute,
} from '@markdoc/markdoc'
import { z } from 'zod'

/**
 * Single source of truth for the allowlisted Markdoc tag registry (D03, spec §4).
 * Both API validation (`docs.write`) and the web reader import from here.
 */

export const MARKDOC_ATTRIBUTE_MAX_DEPTH = 8

export const MARKDOC_DISABLED_TAGS = [
  'if',
  'else',
  'partial',
  'slot',
] as const
export type MarkdocDisabledTagName = (typeof MARKDOC_DISABLED_TAGS)[number]

export const MARKDOC_DISABLED_FUNCTIONS = [
  'and',
  'or',
  'not',
  'equals',
  'default',
  'debug',
] as const

export const MARKDOC_TAG_NAMES = [
  'endpoint',
  'method',
  'attribute',
  'enum-value',
  'returns',
  'errors',
  'error',
  'code-tabs',
  'code',
  'callout',
  'steps',
  'step',
  'tabs',
  'tab',
  'entity',
  'state-machine',
  'state',
  'transition',
  'side-effects',
  'rule',
  'source',
  'decision',
  'sequence',
  'sequence-step',
  'under-the-hood',
  'used-by',
  'visibility',
  'table',
] as const

export type MarkdocTagName = (typeof MARKDOC_TAG_NAMES)[number]

const ALLOWED_TAG_SET = new Set<string>(MARKDOC_TAG_NAMES)
const DISABLED_TAG_SET = new Set<string>(MARKDOC_DISABLED_TAGS)

export function isAllowedMarkdocTag(name: string): name is MarkdocTagName {
  return ALLOWED_TAG_SET.has(name)
}

export function isDisabledMarkdocTag(
  name: string
): name is MarkdocDisabledTagName {
  return DISABLED_TAG_SET.has(name)
}

/**
 * Forbidden attributes rejected on every tag and Markdown node annotation (spec §4.2):
 * arbitrary `style`, `class`, and `on*` event handler attributes are never allowed.
 */
export function isForbiddenMarkdocAttribute(name: string): boolean {
  const lower = name.toLowerCase()
  return lower === 'style' || lower === 'class' || /^on[a-z]/i.test(name)
}

// ---------------------------------------------------------------------------
// Shared Zod primitives
// ---------------------------------------------------------------------------

const nonEmptyString = z.string().trim().min(1)
const optionalId = nonEmptyString.optional()

/** Official ISO 3166-1 alpha-2 country codes (spec §4.2 callout.region / rule.regions). */
export const ISO_3166_1_ALPHA_2_CODES: readonly string[] = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ ' +
  'BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ ' +
  'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ ' +
  'DE DJ DK DM DO DZ ' +
  'EC EE EG EH ER ES ET ' +
  'FI FJ FK FM FO FR ' +
  'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY ' +
  'HK HM HN HR HT HU ' +
  'ID IE IL IM IN IO IQ IR IS IT ' +
  'JE JM JO JP ' +
  'KE KG KH KI KM KN KP KR KW KY KZ ' +
  'LA LB LC LI LK LR LS LT LU LV LY ' +
  'MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ ' +
  'NA NC NE NF NG NI NL NO NP NR NU NZ ' +
  'OM ' +
  'PA PE PF PG PH PK PL PM PN PR PS PT PW PY ' +
  'QA ' +
  'RE RO RS RU RW ' +
  'SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ ' +
  'TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ ' +
  'UA UG UM US UY UZ ' +
  'VA VC VE VG VI VN VU ' +
  'WF WS ' +
  'YE YT ' +
  'ZA ZM ZW'
).split(' ')

const ISO_3166_1_ALPHA_2_SET = new Set<string>(ISO_3166_1_ALPHA_2_CODES)

const isoCountryCode = z
  .string()
  .refine(
    (value) => ISO_3166_1_ALPHA_2_SET.has(value),
    'must be a valid ISO 3166-1 alpha-2 country code such as "JM" or "US"'
  )
const regionCode = z
  .string()
  .refine(
    (value) => value === 'all' || ISO_3166_1_ALPHA_2_SET.has(value),
    'each region must be a valid ISO 3166-1 alpha-2 country code such as "JM" or "all"'
  )
const workspaceRelativePath = nonEmptyString.refine(
  (value) =>
    !value.startsWith('/') &&
    !value.startsWith('\\') &&
    !/^[A-Za-z]:/.test(value) &&
    !/(?:^|[\\/])\.\.(?:[\\/]|$)/.test(value),
  'must be a workspace-relative path without leading "/" or ".."'
)

export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const
export const ENDPOINT_AUDIENCES = ['public', 'internal'] as const
export const METHOD_KINDS = ['sdk', 'function', 'mcp', 'cli'] as const
export const ATTRIBUTE_LOCATIONS = [
  'path',
  'query',
  'header',
  'body',
  'arg',
  'flag',
  'env',
  'prop',
] as const
export const ERROR_STATES = ['active', 'deprecated', 'renamed'] as const
export const CODE_KINDS = ['request', 'response', 'snippet'] as const
export const CODE_PANELS = ['aside', 'inline'] as const
export const CODE_VARIANTS = ['default', 'local-development', 'legacy'] as const
export const CALLOUT_TYPES = [
  'note',
  'caution',
  'warning',
  'mistake',
  'tip',
  'preview',
  'regional',
] as const
export const STEPS_VARIANTS = ['numbered', 'collapsible', 'checklist'] as const
export const STEP_SCOPES = [
  'client',
  'server',
  'dashboard',
  'api',
  'operator',
] as const
export const ENTITY_KINDS = [
  'data-model',
  'api-resource',
  'service',
  'module',
  'package',
  'workflow',
] as const
export const RULE_STATUSES = ['specified', 'observed', 'undefined'] as const
export const SOURCE_ROLES = ['owner', 'enforcer', 'caller', 'test'] as const
export const DECISION_STATUSES_MARKDOC = [
  'accepted',
  'superseded',
  'proposed',
] as const
export const UNDER_THE_HOOD_LAYERS = ['internals', 'operations'] as const
export const VISIBILITY_AUDIENCES = [
  'all',
  'humans',
  'agents',
  'maintainers',
] as const

// ---------------------------------------------------------------------------
// Per-tag Zod attribute schemas (spec §4.2)
// ---------------------------------------------------------------------------

export const endpointAttributesSchema = z.strictObject({
  id: optionalId,
  method: z.enum(HTTP_METHODS),
  path: nonEmptyString,
  auth: nonEmptyString,
  dataScope: nonEmptyString.optional(),
  operationId: nonEmptyString.optional(),
  audience: z.enum(ENDPOINT_AUDIENCES).default('public'),
  deprecated: z.boolean().default(false),
})

export const methodAttributesSchema = z.strictObject({
  id: optionalId,
  name: nonEmptyString,
  signature: nonEmptyString,
  kind: z.enum(METHOD_KINDS).default('sdk'),
  package: nonEmptyString.optional(),
  since: nonEmptyString.optional(),
  async: z.boolean().default(false),
  deprecated: z.boolean().default(false),
})

export const attributeAttributesSchema = z.strictObject({
  id: optionalId,
  name: nonEmptyString,
  type: nonEmptyString,
  required: z.boolean().default(false),
  nullable: z.boolean().default(false),
  expandable: z.boolean().default(false),
  includable: z.boolean().default(false),
  in: z.enum(ATTRIBUTE_LOCATIONS).optional(),
  default: z.union([z.string(), z.number().finite(), z.boolean()]).optional(),
  secondary: z.boolean().default(false),
  secret: z.boolean().default(false),
  pii: z.boolean().default(false),
  deprecated: z.boolean().default(false),
})

export const enumValueAttributesSchema = z.strictObject({
  id: optionalId,
  value: nonEmptyString,
  default: z.boolean().default(false),
})

export const returnsAttributesSchema = z.strictObject({
  id: optionalId,
  status: z.union([z.number().int().positive(), nonEmptyString]).optional(),
  type: nonEmptyString.optional(),
  description: nonEmptyString.optional(),
})

export const errorsAttributesSchema = z.strictObject({
  id: optionalId,
  title: nonEmptyString.default('Errors'),
  searchable: z.boolean().default(false),
})

export const errorAttributesSchema = z.strictObject({
  id: optionalId,
  code: nonEmptyString,
  status: z.number().int().min(100).max(599).optional(),
  retryable: z.boolean().default(false),
  domain: nonEmptyString.optional(),
  state: z.enum(ERROR_STATES).default('active'),
  renamedTo: nonEmptyString.optional(),
})

export const codeTabsAttributesSchema = z.strictObject({
  id: optionalId,
  title: nonEmptyString.optional(),
  syncKey: nonEmptyString.default('codeLanguage'),
})

export const codeAttributesSchema = z.strictObject({
  id: optionalId,
  language: nonEmptyString,
  title: nonEmptyString.optional(),
  kind: z.enum(CODE_KINDS).default('snippet'),
  panel: z.enum(CODE_PANELS).default('inline'),
  variant: z.enum(CODE_VARIANTS).default('default'),
})

export const calloutAttributesSchema = z.strictObject({
  id: optionalId,
  type: z.enum(CALLOUT_TYPES).default('note'),
  title: nonEmptyString.optional(),
  region: isoCountryCode.optional(),
})

export const stepsAttributesSchema = z.strictObject({
  id: optionalId,
  variant: z.enum(STEPS_VARIANTS).default('numbered'),
})

export const stepAttributesSchema = z.strictObject({
  id: optionalId,
  title: nonEmptyString,
  scope: z.enum(STEP_SCOPES).optional(),
  expanded: z.boolean().default(true),
  destructive: z.boolean().default(false),
})

export const tabsAttributesSchema = z.strictObject({
  id: optionalId,
  syncKey: nonEmptyString.optional(),
  defaultTab: nonEmptyString.optional(),
})

export const tabAttributesSchema = z.strictObject({
  id: optionalId,
  label: nonEmptyString,
  value: nonEmptyString.optional(),
})

export const entityAttributesSchema = z.strictObject({
  id: optionalId,
  name: nonEmptyString,
  entityKey: nonEmptyString,
  kind: z.enum(ENTITY_KINDS),
  owner: nonEmptyString.optional(),
})

export const stateMachineAttributesSchema = z.strictObject({
  id: optionalId,
  entity: nonEmptyString,
  initial: nonEmptyString,
  title: nonEmptyString.optional(),
})

export const stateAttributesSchema = z.strictObject({
  id: nonEmptyString,
  label: nonEmptyString,
  terminal: z.boolean().default(false),
  computedBadge: nonEmptyString.optional(),
})

export const transitionAttributesSchema = z.strictObject({
  id: optionalId,
  from: nonEmptyString,
  to: nonEmptyString,
  event: nonEmptyString,
  condition: nonEmptyString.optional(),
  allowed: z.boolean().default(true),
  sideEffects: nonEmptyString.optional(),
})

export const sideEffectsAttributesSchema = z.strictObject({
  id: optionalId,
  title: nonEmptyString.default('Side effects'),
  async: z.boolean().default(false),
})

export const ruleAttributesSchema = z.strictObject({
  id: nonEmptyString,
  name: nonEmptyString,
  status: z.enum(RULE_STATUSES),
  regions: z.array(regionCode).min(1).optional(),
})

export const sourceAttributesSchema = z.strictObject({
  id: optionalId,
  path: workspaceRelativePath,
  symbol: nonEmptyString.optional(),
  line: z.number().int().positive().optional(),
  role: z.enum(SOURCE_ROLES).default('owner'),
})

export const decisionAttributesSchema = z.strictObject({
  id: nonEmptyString,
  plan: nonEmptyString.optional(),
  status: z.enum(DECISION_STATUSES_MARKDOC).default('accepted'),
  summary: nonEmptyString.optional(),
})

export const sequenceActorSchema = z.strictObject({
  id: nonEmptyString,
  label: nonEmptyString,
})

export const sequenceAttributesSchema = z.strictObject({
  id: optionalId,
  title: nonEmptyString,
  actors: z
    .array(sequenceActorSchema)
    .min(1, 'must list at least one {id, label} actor')
    .superRefine((actors, ctx) => {
      const seen = new Set<string>()
      for (let i = 0; i < actors.length; i += 1) {
        const actor = actors[i]!
        if (seen.has(actor.id)) {
          ctx.addIssue({
            code: 'custom',
            path: [i, 'id'],
            message: `duplicate actor id "${actor.id}"`,
          })
        }
        seen.add(actor.id)
      }
    }),
  caption: nonEmptyString.optional(),
})

export const sequenceStepAttributesSchema = z.strictObject({
  id: optionalId,
  from: nonEmptyString,
  to: nonEmptyString,
  label: nonEmptyString,
  sync: z.boolean().default(true),
  source: nonEmptyString.optional(),
})

export const underTheHoodAttributesSchema = z.strictObject({
  id: optionalId,
  title: nonEmptyString.default('Under the hood'),
  targetEntity: nonEmptyString.optional(),
  layer: z.enum(UNDER_THE_HOOD_LAYERS).default('internals'),
  defaultOpen: z.boolean().default(false),
})

export const usedByAttributesSchema = z.strictObject({
  id: optionalId,
  title: nonEmptyString.default('Used by'),
  targets: z.array(nonEmptyString).optional(),
})

export const visibilityAttributesSchema = z.strictObject({
  id: optionalId,
  for: z.enum(VISIBILITY_AUDIENCES),
})

export const tableAttributesSchema = z.strictObject({
  id: optionalId,
})

export const MARKDOC_TAG_ATTRIBUTE_SCHEMAS = {
  endpoint: endpointAttributesSchema,
  method: methodAttributesSchema,
  attribute: attributeAttributesSchema,
  'enum-value': enumValueAttributesSchema,
  returns: returnsAttributesSchema,
  errors: errorsAttributesSchema,
  error: errorAttributesSchema,
  'code-tabs': codeTabsAttributesSchema,
  code: codeAttributesSchema,
  callout: calloutAttributesSchema,
  steps: stepsAttributesSchema,
  step: stepAttributesSchema,
  tabs: tabsAttributesSchema,
  tab: tabAttributesSchema,
  entity: entityAttributesSchema,
  'state-machine': stateMachineAttributesSchema,
  state: stateAttributesSchema,
  transition: transitionAttributesSchema,
  'side-effects': sideEffectsAttributesSchema,
  rule: ruleAttributesSchema,
  source: sourceAttributesSchema,
  decision: decisionAttributesSchema,
  sequence: sequenceAttributesSchema,
  'sequence-step': sequenceStepAttributesSchema,
  'under-the-hood': underTheHoodAttributesSchema,
  'used-by': usedByAttributesSchema,
  visibility: visibilityAttributesSchema,
  table: tableAttributesSchema,
} as const satisfies Record<MarkdocTagName, z.ZodType>

// ---------------------------------------------------------------------------
// Tag metadata & Markdoc Schema registry
// ---------------------------------------------------------------------------

export type MarkdocAttributeDescriptor = {
  schema: SchemaAttribute
  required?: boolean
  allowedValues?: readonly string[]
  expectedFormat: string
  example?: string
}

export type MarkdocChildrenRule = {
  /** Allowed non-tag Markdown block/inline node types. */
  nodes: readonly NodeType[]
  /** Allowed Markdoc child tag names. */
  tags: readonly MarkdocTagName[]
  /** Tag body accepts only inline prose (or empty), never block structures or nested tags. */
  inlineOnly?: boolean
  /** Tag accepts a single fenced code block or plain code text (`code`). */
  codeBody?: boolean
  /** Built-in Markdoc table structure (`table`). */
  builtInTable?: boolean
  /** Human-readable allowed children list for teaching errors. */
  display: readonly string[]
}

export type MarkdocTagDefinition = {
  name: MarkdocTagName
  /** React component name for Markdoc.transform (omitted on built-in `table`). */
  render?: string
  selfClosing: boolean
  requiredParent: MarkdocTagName | null
  allowedChildren: MarkdocChildrenRule
  attributes: Record<string, MarkdocAttributeDescriptor>
  attributesSchema: z.ZodType
}

const strAttr = (
  opts: {
    required?: boolean
    default?: string
    example?: string
    expectedFormat?: string
  } = {}
): MarkdocAttributeDescriptor => ({
  schema: {
    type: String,
    ...(opts.required ? { required: true } : {}),
    ...(opts.default !== undefined ? { default: opts.default } : {}),
  },
  required: opts.required,
  expectedFormat: opts.expectedFormat ?? 'a non-empty string',
  example: opts.example,
})

const boolAttr = (defaultValue: boolean): MarkdocAttributeDescriptor => ({
  schema: { type: Boolean, default: defaultValue },
  expectedFormat: 'a boolean (true or false)',
})

const enumAttr = (
  values: readonly string[],
  opts: { required?: boolean; default?: string; example?: string } = {}
): MarkdocAttributeDescriptor => ({
  schema: {
    type: String,
    matches: [...values],
    ...(opts.required ? { required: true } : {}),
    ...(opts.default !== undefined ? { default: opts.default } : {}),
  },
  required: opts.required,
  allowedValues: values,
  expectedFormat: `one of ${values.map((v) => `"${v}"`).join(', ')}`,
  example: opts.example ?? `"${values[0]}"`,
})

const idOptionalAttr: MarkdocAttributeDescriptor = strAttr({
  expectedFormat: 'a non-empty string anchor id',
})

export const MARKDOC_TAG_REGISTRY: Record<MarkdocTagName, MarkdocTagDefinition> =
  {
    endpoint: {
      name: 'endpoint',
      render: 'Endpoint',
      selfClosing: false,
      requiredParent: null,
      allowedChildren: {
        nodes: ['paragraph', 'fence'],
        tags: [
          'attribute',
          'returns',
          'errors',
          'side-effects',
          'code-tabs',
          'code',
          'under-the-hood',
          'source',
          'decision',
        ],
        display: [
          'paragraph',
          'attribute',
          'returns',
          'errors',
          'side-effects',
          'code-tabs',
          'code',
          'under-the-hood',
          'source',
          'decision',
        ],
      },
      attributes: {
        id: idOptionalAttr,
        method: enumAttr(HTTP_METHODS, { required: true, example: '"POST"' }),
        path: strAttr({ required: true, example: '"/v1/customers"' }),
        auth: strAttr({
          required: true,
          example: '"Secret API key with customers:write"',
        }),
        dataScope: strAttr(),
        operationId: strAttr(),
        audience: enumAttr(ENDPOINT_AUDIENCES, { default: 'public' }),
        deprecated: boolAttr(false),
      },
      attributesSchema: endpointAttributesSchema,
    },

    method: {
      name: 'method',
      render: 'Method',
      selfClosing: false,
      requiredParent: null,
      allowedChildren: {
        nodes: ['paragraph', 'fence'],
        tags: [
          'attribute',
          'returns',
          'errors',
          'side-effects',
          'code-tabs',
          'code',
          'under-the-hood',
          'source',
          'decision',
          'used-by',
        ],
        display: [
          'paragraph',
          'attribute',
          'returns',
          'errors',
          'side-effects',
          'code-tabs',
          'code',
          'under-the-hood',
          'source',
          'decision',
          'used-by',
        ],
      },
      attributes: {
        id: idOptionalAttr,
        name: strAttr({ required: true, example: '"customers.create"' }),
        signature: strAttr({
          required: true,
          example: '"client.customers.create(params): Promise<Customer>"',
        }),
        kind: enumAttr(METHOD_KINDS, { default: 'sdk' }),
        package: strAttr(),
        since: strAttr(),
        async: boolAttr(false),
        deprecated: boolAttr(false),
      },
      attributesSchema: methodAttributesSchema,
    },

    attribute: {
      name: 'attribute',
      render: 'Attribute',
      selfClosing: false,
      requiredParent: null,
      allowedChildren: {
        nodes: ['paragraph', 'inline', 'fence'],
        tags: ['attribute', 'enum-value', 'code'],
        display: ['paragraph', 'inline', 'attribute', 'enum-value', 'code'],
      },
      attributes: {
        id: idOptionalAttr,
        name: strAttr({ required: true, example: '"email"' }),
        type: strAttr({ required: true, example: '"string"' }),
        required: boolAttr(false),
        nullable: boolAttr(false),
        expandable: boolAttr(false),
        includable: boolAttr(false),
        in: enumAttr(ATTRIBUTE_LOCATIONS),
        default: {
          schema: { type: [String, Number, Boolean] },
          expectedFormat: 'a string, number, or boolean',
        },
        secondary: boolAttr(false),
        secret: boolAttr(false),
        pii: boolAttr(false),
        deprecated: boolAttr(false),
      },
      attributesSchema: attributeAttributesSchema,
    },

    'enum-value': {
      name: 'enum-value',
      render: 'EnumValue',
      selfClosing: false,
      requiredParent: 'attribute',
      allowedChildren: {
        nodes: ['inline'],
        tags: [],
        inlineOnly: true,
        display: ['inline'],
      },
      attributes: {
        id: idOptionalAttr,
        value: strAttr({ required: true, example: '"immediately"' }),
        default: boolAttr(false),
      },
      attributesSchema: enumValueAttributesSchema,
    },

    returns: {
      name: 'returns',
      render: 'Returns',
      selfClosing: false,
      requiredParent: null,
      allowedChildren: {
        nodes: ['paragraph', 'inline', 'list', 'fence'],
        tags: ['attribute', 'code'],
        display: ['paragraph', 'attribute', 'code', 'list'],
      },
      attributes: {
        id: idOptionalAttr,
        status: {
          schema: { type: [Number, String] },
          expectedFormat: 'a positive integer or non-empty string such as 200',
        },
        type: strAttr(),
        description: strAttr(),
      },
      attributesSchema: returnsAttributesSchema,
    },

    errors: {
      name: 'errors',
      render: 'Errors',
      selfClosing: false,
      requiredParent: null,
      allowedChildren: {
        nodes: [],
        tags: ['error'],
        display: ['error'],
      },
      attributes: {
        id: idOptionalAttr,
        title: strAttr({ default: 'Errors' }),
        searchable: boolAttr(false),
      },
      attributesSchema: errorsAttributesSchema,
    },

    error: {
      name: 'error',
      render: 'ErrorItem',
      selfClosing: false,
      requiredParent: 'errors',
      allowedChildren: {
        nodes: ['paragraph', 'inline'],
        tags: ['source'],
        display: ['paragraph', 'inline', 'source'],
      },
      attributes: {
        id: idOptionalAttr,
        code: strAttr({ required: true, example: '"customer/email_in_use"' }),
        status: {
          schema: { type: Number },
          expectedFormat: 'an integer HTTP status code between 100 and 599',
        },
        retryable: boolAttr(false),
        domain: strAttr(),
        state: enumAttr(ERROR_STATES, { default: 'active' }),
        renamedTo: strAttr(),
      },
      attributesSchema: errorAttributesSchema,
    },

    'code-tabs': {
      name: 'code-tabs',
      render: 'CodeTabs',
      selfClosing: false,
      requiredParent: null,
      allowedChildren: {
        nodes: [],
        tags: ['code'],
        display: ['code'],
      },
      attributes: {
        id: idOptionalAttr,
        title: strAttr(),
        syncKey: strAttr({ default: 'codeLanguage' }),
      },
      attributesSchema: codeTabsAttributesSchema,
    },

    code: {
      name: 'code',
      render: 'CodeBlock',
      selfClosing: false,
      requiredParent: null,
      allowedChildren: {
        nodes: ['fence'],
        tags: [],
        codeBody: true,
        display: ['fence', 'plain code text'],
      },
      attributes: {
        id: idOptionalAttr,
        language: strAttr({ required: true, example: '"ts"' }),
        title: strAttr(),
        kind: enumAttr(CODE_KINDS, { default: 'snippet' }),
        panel: enumAttr(CODE_PANELS, { default: 'inline' }),
        variant: enumAttr(CODE_VARIANTS, { default: 'default' }),
      },
      attributesSchema: codeAttributesSchema,
    },

    callout: {
      name: 'callout',
      render: 'Callout',
      selfClosing: false,
      requiredParent: null,
      allowedChildren: {
        nodes: ['paragraph', 'list', 'fence', 'link'],
        tags: ['code'],
        display: ['paragraph', 'list', 'code', 'link'],
      },
      attributes: {
        id: idOptionalAttr,
        type: enumAttr(CALLOUT_TYPES, { default: 'note' }),
        title: strAttr(),
        region: strAttr({
          expectedFormat:
            'a two-letter uppercase ISO country code such as "JM" or "US"',
        }),
      },
      attributesSchema: calloutAttributesSchema,
    },

    steps: {
      name: 'steps',
      render: 'Steps',
      selfClosing: false,
      requiredParent: null,
      allowedChildren: {
        nodes: [],
        tags: ['step'],
        display: ['step'],
      },
      attributes: {
        id: idOptionalAttr,
        variant: enumAttr(STEPS_VARIANTS, { default: 'numbered' }),
      },
      attributesSchema: stepsAttributesSchema,
    },

    step: {
      name: 'step',
      render: 'Step',
      selfClosing: false,
      requiredParent: 'steps',
      allowedChildren: {
        nodes: ['paragraph', 'list', 'fence', 'table'],
        tags: ['tabs', 'code-tabs', 'code', 'callout', 'table'],
        display: [
          'paragraph',
          'list',
          'tabs',
          'code-tabs',
          'code',
          'callout',
          'table',
        ],
      },
      attributes: {
        id: idOptionalAttr,
        title: strAttr({ required: true, example: '"Create an invoice draft"' }),
        scope: enumAttr(STEP_SCOPES),
        expanded: boolAttr(true),
        destructive: boolAttr(false),
      },
      attributesSchema: stepAttributesSchema,
    },

    tabs: {
      name: 'tabs',
      render: 'Tabs',
      selfClosing: false,
      requiredParent: null,
      allowedChildren: {
        nodes: [],
        tags: ['tab'],
        display: ['tab'],
      },
      attributes: {
        id: idOptionalAttr,
        syncKey: strAttr(),
        defaultTab: strAttr(),
      },
      attributesSchema: tabsAttributesSchema,
    },

    tab: {
      name: 'tab',
      render: 'Tab',
      selfClosing: false,
      requiredParent: 'tabs',
      allowedChildren: {
        nodes: ['paragraph', 'list', 'fence', 'table'],
        tags: ['steps', 'callout', 'code-tabs', 'code', 'table'],
        display: [
          'paragraph',
          'list',
          'steps',
          'callout',
          'code-tabs',
          'code',
          'table',
        ],
      },
      attributes: {
        id: idOptionalAttr,
        label: strAttr({ required: true, example: '"With the API"' }),
        value: strAttr(),
      },
      attributesSchema: tabAttributesSchema,
    },

    entity: {
      name: 'entity',
      render: 'Entity',
      selfClosing: false,
      requiredParent: null,
      allowedChildren: {
        nodes: ['paragraph'],
        tags: ['attribute', 'used-by', 'under-the-hood', 'source', 'decision'],
        display: [
          'paragraph',
          'attribute',
          'used-by',
          'under-the-hood',
          'source',
          'decision',
        ],
      },
      attributes: {
        id: idOptionalAttr,
        name: strAttr({ required: true, example: '"Invoice"' }),
        entityKey: strAttr({
          required: true,
          example: '"data-model:apps/api/Invoice"',
        }),
        kind: enumAttr(ENTITY_KINDS, { required: true, example: '"data-model"' }),
        owner: strAttr(),
      },
      attributesSchema: entityAttributesSchema,
    },

    'state-machine': {
      name: 'state-machine',
      render: 'StateMachine',
      selfClosing: false,
      requiredParent: null,
      allowedChildren: {
        nodes: [],
        tags: ['state', 'transition'],
        display: ['state', 'transition'],
      },
      attributes: {
        id: idOptionalAttr,
        entity: strAttr({ required: true, example: '"Invoice"' }),
        initial: strAttr({ required: true, example: '"draft"' }),
        title: strAttr(),
      },
      attributesSchema: stateMachineAttributesSchema,
    },

    state: {
      name: 'state',
      render: 'State',
      selfClosing: false,
      requiredParent: 'state-machine',
      allowedChildren: {
        nodes: ['inline'],
        tags: [],
        inlineOnly: true,
        display: ['inline'],
      },
      attributes: {
        id: strAttr({ required: true, example: '"draft"' }),
        label: strAttr({ required: true, example: '"Draft"' }),
        terminal: boolAttr(false),
        computedBadge: strAttr(),
      },
      attributesSchema: stateAttributesSchema,
    },

    transition: {
      name: 'transition',
      render: 'Transition',
      selfClosing: false,
      requiredParent: 'state-machine',
      allowedChildren: {
        nodes: ['inline'],
        tags: [],
        inlineOnly: true,
        display: ['inline'],
      },
      attributes: {
        id: idOptionalAttr,
        from: strAttr({ required: true, example: '"draft"' }),
        to: strAttr({ required: true, example: '"open"' }),
        event: strAttr({ required: true, example: '"Finalize"' }),
        condition: strAttr(),
        allowed: boolAttr(true),
        sideEffects: strAttr(),
      },
      attributesSchema: transitionAttributesSchema,
    },

    'side-effects': {
      name: 'side-effects',
      render: 'SideEffects',
      selfClosing: false,
      requiredParent: null,
      allowedChildren: {
        nodes: ['list', 'paragraph'],
        tags: [],
        display: ['list', 'paragraph'],
      },
      attributes: {
        id: idOptionalAttr,
        title: strAttr({ default: 'Side effects' }),
        async: boolAttr(false),
      },
      attributesSchema: sideEffectsAttributesSchema,
    },

    rule: {
      name: 'rule',
      render: 'Rule',
      selfClosing: false,
      requiredParent: null,
      allowedChildren: {
        nodes: ['paragraph', 'table'],
        tags: ['decision', 'source', 'table'],
        display: ['paragraph', 'table', 'decision', 'source'],
      },
      attributes: {
        id: strAttr({ required: true, example: '"late-fee-grace"' }),
        name: strAttr({
          required: true,
          example: '"Overdue reminder cadence"',
        }),
        status: enumAttr(RULE_STATUSES, {
          required: true,
          example: '"specified"',
        }),
        regions: {
          schema: { type: Array },
          expectedFormat:
            'a non-empty array of two-letter ISO country codes such as ["JM", "US"] or ["all"]',
        },
      },
      attributesSchema: ruleAttributesSchema,
    },

    source: {
      name: 'source',
      render: 'Source',
      selfClosing: true,
      requiredParent: null,
      allowedChildren: {
        nodes: [],
        tags: [],
        display: [],
      },
      attributes: {
        id: idOptionalAttr,
        path: strAttr({
          required: true,
          example: '"apps/api/src/modules/invoices/reminders.service.ts"',
          expectedFormat:
            'a workspace-relative file path without leading "/" or ".."',
        }),
        symbol: strAttr(),
        line: {
          schema: { type: Number },
          expectedFormat: 'a positive integer line number',
        },
        role: enumAttr(SOURCE_ROLES, { default: 'owner' }),
      },
      attributesSchema: sourceAttributesSchema,
    },

    decision: {
      name: 'decision',
      render: 'Decision',
      selfClosing: false,
      requiredParent: null,
      allowedChildren: {
        nodes: ['inline'],
        tags: [],
        inlineOnly: true,
        display: ['inline'],
      },
      attributes: {
        id: strAttr({ required: true, example: '"D04"' }),
        plan: strAttr(),
        status: enumAttr(DECISION_STATUSES_MARKDOC, { default: 'accepted' }),
        summary: strAttr(),
      },
      attributesSchema: decisionAttributesSchema,
    },

    sequence: {
      name: 'sequence',
      render: 'Sequence',
      selfClosing: false,
      requiredParent: null,
      allowedChildren: {
        nodes: [],
        tags: ['sequence-step'],
        display: ['sequence-step'],
      },
      attributes: {
        id: idOptionalAttr,
        title: strAttr({ required: true, example: '"Checkout payment flow"' }),
        actors: {
          schema: { type: Array, required: true },
          required: true,
          expectedFormat:
            'a non-empty array of {id, label} objects with unique ids',
          example: '[{id:"client",label:"Client"},{id:"api",label:"API"}]',
        },
        caption: strAttr(),
      },
      attributesSchema: sequenceAttributesSchema,
    },

    'sequence-step': {
      name: 'sequence-step',
      render: 'SequenceStep',
      selfClosing: false,
      requiredParent: 'sequence',
      allowedChildren: {
        nodes: ['inline'],
        tags: [],
        inlineOnly: true,
        display: ['inline'],
      },
      attributes: {
        id: idOptionalAttr,
        from: strAttr({ required: true, example: '"client"' }),
        to: strAttr({ required: true, example: '"api"' }),
        label: strAttr({ required: true, example: '"POST /v1/customers"' }),
        sync: boolAttr(true),
        source: strAttr(),
      },
      attributesSchema: sequenceStepAttributesSchema,
    },

    'under-the-hood': {
      name: 'under-the-hood',
      render: 'UnderTheHood',
      selfClosing: false,
      requiredParent: null,
      allowedChildren: {
        nodes: ['paragraph', 'list'],
        tags: [
          'entity',
          'method',
          'rule',
          'state-machine',
          'sequence',
          'source',
          'decision',
          'used-by',
        ],
        display: [
          'paragraph',
          'list',
          'entity',
          'method',
          'rule',
          'state-machine',
          'sequence',
          'source',
          'decision',
          'used-by',
        ],
      },
      attributes: {
        id: idOptionalAttr,
        title: strAttr({ default: 'Under the hood' }),
        targetEntity: strAttr(),
        layer: enumAttr(UNDER_THE_HOOD_LAYERS, { default: 'internals' }),
        defaultOpen: boolAttr(false),
      },
      attributesSchema: underTheHoodAttributesSchema,
    },

    'used-by': {
      name: 'used-by',
      render: 'UsedBy',
      selfClosing: false,
      requiredParent: null,
      allowedChildren: {
        nodes: ['list', 'paragraph'],
        tags: [],
        display: ['list', 'paragraph'],
      },
      attributes: {
        id: idOptionalAttr,
        title: strAttr({ default: 'Used by' }),
        targets: {
          schema: { type: Array },
          expectedFormat: 'an array of non-empty unitKey or pageKey strings',
        },
      },
      attributesSchema: usedByAttributesSchema,
    },

    visibility: {
      name: 'visibility',
      render: 'Visibility',
      selfClosing: false,
      requiredParent: null,
      allowedChildren: {
        nodes: ['paragraph', 'list', 'fence'],
        tags: ['callout', 'code'],
        display: ['paragraph', 'list', 'callout', 'code'],
      },
      attributes: {
        id: idOptionalAttr,
        for: enumAttr(VISIBILITY_AUDIENCES, {
          required: true,
          example: '"agents"',
        }),
      },
      attributesSchema: visibilityAttributesSchema,
    },

    table: {
      name: 'table',
      selfClosing: false,
      requiredParent: null,
      allowedChildren: {
        nodes: ['table'],
        tags: [],
        builtInTable: true,
        display: ['table'],
      },
      attributes: {
        id: idOptionalAttr,
      },
      attributesSchema: tableAttributesSchema,
    },
  }

function toMarkdocTagSchema(def: MarkdocTagDefinition): Schema {
  if (def.allowedChildren.builtInTable) {
    return {
      ...Markdoc.tags.table,
      attributes: {
        id: def.attributes.id!.schema,
      },
    }
  }
  const attributes: Record<string, SchemaAttribute> = {}
  for (const [key, desc] of Object.entries(def.attributes)) {
    attributes[key] = desc.schema
  }
  return {
    ...(def.render ? { render: def.render } : {}),
    ...(def.selfClosing ? { selfClosing: true } : {}),
    attributes,
  }
}

export const MARKDOC_TAGS: Record<MarkdocTagName, Schema> = Object.fromEntries(
  MARKDOC_TAG_NAMES.map((name) => [
    name,
    toMarkdocTagSchema(MARKDOC_TAG_REGISTRY[name]),
  ])
) as Record<MarkdocTagName, Schema>

// Explicitly shadow Markdoc's built-in conditional/partial/slot tags and
// built-in functions with `undefined` so `Markdoc.validate` / `Markdoc.transform`
// (which spread built-ins before config) cannot resolve or execute them.
const disabledTagOverrides = Object.fromEntries(
  MARKDOC_DISABLED_TAGS.map((name) => [name, undefined])
) as unknown as Record<string, Schema>

const disabledFunctionOverrides = Object.fromEntries(
  MARKDOC_DISABLED_FUNCTIONS.map((name) => [name, undefined])
) as unknown as Record<string, ConfigFunction>

export const MARKDOC_CONFIG: Config = {
  nodes: { ...Markdoc.nodes },
  tags: {
    ...disabledTagOverrides,
    ...MARKDOC_TAGS,
  },
  variables: {},
  functions: { ...disabledFunctionOverrides },
  partials: {},
  validation: {
    validateFunctions: true,
  },
}
