import { validateDefinition } from './registry.js'
import {
  fieldIdSchema,
  viewColumnsSchema,
  viewGroupSchema,
  viewLayoutSchema,
  viewRefSchema,
  viewSortSchema,
  type ResourceViewsDefinition,
  type ViewColumns,
  type ViewDefinition,
  type ViewGroup,
  type ViewSort,
  type ViewUrlDecodeError,
  type ViewUrlDecodeErrorCode,
  type ViewUrlDecodeResult,
  type ViewUrlParam,
  type ViewUrlState,
} from './schemas.js'

/** Query parameter names carrying view state, in canonical order. */
export const VIEW_URL_PARAMS = [
  'view',
  'filter',
  'sort',
  'columns',
  'group',
  'density',
  'wrapText',
  'layout',
] as const satisfies readonly ViewUrlParam[]

/** Longest accepted encoded `filter` value, in characters. */
export const MAX_ENCODED_FILTER_LENGTH = 8192

/** Search parameters accepted by the URL decoder. */
export type ViewUrlInput =
  | URLSearchParams
  | Readonly<Record<string, string | readonly string[] | undefined>>

/** Encodes UTF-8 text as unpadded base64url. */
export function base64UrlEncode(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Returns `null` when the input is not valid base64url or not valid UTF-8. */
export function base64UrlDecode(encoded: string): string | null {
  if (!/^[A-Za-z0-9_-]*$/.test(encoded) || encoded.length % 4 === 1) {
    return null
  }
  try {
    const padded = encoded
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(encoded.length / 4) * 4, '=')
    const binary = atob(padded)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}

/** Encodes a filter tree as base64url JSON. */
export function encodeFilterParam(filter: ViewGroup): string {
  return base64UrlEncode(JSON.stringify(filter))
}

/** Encodes sort rules as comma-separated "field" or "-field" tokens. */
export function encodeSortParam(sort: ViewSort): string {
  return sort
    .map((item) => (item.direction === 'desc' ? `-${item.field}` : item.field))
    .join(',')
}

/** Encodes column ids as a comma-separated list. */
export function encodeColumnsParam(columns: ViewColumns): string {
  return columns.join(',')
}

/**
 * Encodes view state into query parameters (D07). Absent parts are
 * left out so a default view produces no parameters at all.
 */
export function encodeViewState(
  state: ViewUrlState
): Partial<Record<ViewUrlParam, string>> {
  const params: Partial<Record<ViewUrlParam, string>> = {}

  if (state.view) params.view = state.view
  // An empty filter is an explicit replacement, not inherited state.
  if (state.filter) {
    params.filter = encodeFilterParam(state.filter)
  }
  if (state.sort) {
    params.sort = encodeSortParam(state.sort)
  }
  if (state.columns && state.columns.length > 0) {
    params.columns = encodeColumnsParam(state.columns)
  }
  if (state.group !== undefined) params.group = state.group ?? ''
  if (state.density) params.density = state.density
  if (state.wrapText !== undefined) params.wrapText = String(state.wrapText)
  if (state.layout) params.layout = state.layout

  return params
}

const VIEW_CURSOR_KEYS = [
  'cursor',
  'beforeCursor',
  'after',
  'before',
  'starting_after',
  'ending_before',
] as const

/** Set view parameters, resetting paging when the view, filter or sort changes. */
export function applyViewStateToSearchParams(
  search: URLSearchParams,
  state: ViewUrlState
): URLSearchParams {
  const next = new URLSearchParams(search)
  for (const param of VIEW_URL_PARAMS) next.delete(param)
  const encoded = encodeViewState(state)
  if (
    (['view', 'filter', 'sort'] as const).some(
      (param) => search.get(param) !== (encoded[param] ?? null)
    )
  ) {
    for (const key of VIEW_CURSOR_KEYS) next.delete(key)
  }
  for (const param of VIEW_URL_PARAMS) {
    const value = encoded[param]
    if (value !== undefined) next.set(param, value)
  }
  return next
}

function readParam(
  input: ViewUrlInput,
  name: ViewUrlParam
): string | undefined {
  if (input instanceof URLSearchParams) return input.get(name) ?? undefined
  const raw = input[name]
  const value = Array.isArray(raw) ? raw[0] : raw
  return typeof value === 'string' ? value : undefined
}

function describeFirstError(
  result: ReturnType<typeof validateDefinition>,
  fallback: string
): string {
  return result.valid ? fallback : (result.errors[0]?.message ?? fallback)
}

function validatePart(
  resource: ResourceViewsDefinition,
  part: ViewDefinition
): string | null {
  const result = validateDefinition(resource, part)
  return result.valid ? null : describeFirstError(result, 'Invalid value.')
}

/**
 * Decode URL state (D06). Invalid input yields errors and no executable state.
 * With a resource, also validate fields, sortable fields, columns and system views.
 */
export function decodeViewState(
  input: ViewUrlInput,
  resource?: ResourceViewsDefinition
): ViewUrlDecodeResult {
  const state: ViewUrlState = {}
  const errors: ViewUrlDecodeError[] = []

  const fail = (
    param: ViewUrlParam,
    code: ViewUrlDecodeErrorCode,
    message: string,
    raw: string
  ) => {
    errors.push({ param, code, message, raw: raw.slice(0, 200) })
  }

  const view = readParam(input, 'view')
  if (view) {
    const parsed = viewRefSchema.safeParse(view)
    if (!parsed.success) {
      fail(
        'view',
        'views/invalid-view-ref',
        'View must look like "system:<id>" or "saved:<id>".',
        view
      )
    } else if (
      resource &&
      parsed.data.startsWith('system:') &&
      !Object.prototype.hasOwnProperty.call(
        resource.systemViewsById,
        parsed.data.slice('system:'.length)
      )
    ) {
      fail(
        'view',
        'views/unknown-system-view',
        `Unknown system view "${parsed.data}".`,
        view
      )
    } else {
      state.view = parsed.data
    }
  }

  const filter = readParam(input, 'filter')
  if (filter !== undefined) {
    if (filter.length > MAX_ENCODED_FILTER_LENGTH) {
      fail(
        'filter',
        'views/invalid-filter-encoding',
        'Filter is too long.',
        filter
      )
    } else {
      const json = base64UrlDecode(filter)
      if (json === null) {
        fail(
          'filter',
          'views/invalid-filter-encoding',
          'Filter is not valid base64url text.',
          filter
        )
      } else {
        let value: unknown
        let parsedJson = true
        try {
          value = JSON.parse(json)
        } catch {
          parsedJson = false
          fail(
            'filter',
            'views/invalid-filter-json',
            'Filter is not valid JSON.',
            filter
          )
        }
        if (parsedJson) {
          const parsed = viewGroupSchema.safeParse(value)
          if (!parsed.success) {
            fail(
              'filter',
              'views/invalid-filter-tree',
              parsed.error.issues[0]?.message ??
                'Filter is not a valid condition tree.',
              filter
            )
          } else {
            const message = resource
              ? validatePart(resource, { filter: parsed.data })
              : null
            if (message) {
              fail('filter', 'views/invalid-filter-tree', message, filter)
            } else {
              state.filter = parsed.data
            }
          }
        }
      }
    }
  }

  const sort = readParam(input, 'sort')
  if (sort === '') state.sort = []
  else if (sort) {
    const items = sort.split(',').map((token) => {
      const desc = token.startsWith('-')
      return {
        field: desc ? token.slice(1) : token,
        direction: desc ? ('desc' as const) : ('asc' as const),
      }
    })
    const parsed = viewSortSchema.safeParse(items)
    if (!parsed.success) {
      fail(
        'sort',
        'views/invalid-sort-param',
        parsed.error.issues[0]?.message ?? 'Invalid sort.',
        sort
      )
    } else {
      const message = resource
        ? validatePart(resource, { sort: parsed.data })
        : null
      if (message) fail('sort', 'views/invalid-sort-param', message, sort)
      else state.sort = parsed.data
    }
  }

  const columns = readParam(input, 'columns')
  if (columns) {
    const parsed = viewColumnsSchema.safeParse(columns.split(','))
    if (!parsed.success) {
      fail(
        'columns',
        'views/invalid-columns-param',
        parsed.error.issues[0]?.message ?? 'Invalid columns.',
        columns
      )
    } else {
      const message = resource
        ? validatePart(resource, { columns: parsed.data })
        : null
      if (message)
        fail('columns', 'views/invalid-columns-param', message, columns)
      else state.columns = parsed.data
    }
  }

  const group = readParam(input, 'group')
  if (group === '') state.group = null
  else if (group) {
    if (!fieldIdSchema.safeParse(group).success) {
      fail('group', 'views/invalid-group-param', 'Invalid group field.', group)
    } else {
      const message = resource
        ? validatePart(resource, { display: { groupBy: group } })
        : null
      if (message) fail('group', 'views/invalid-group-param', message, group)
      else state.group = group
    }
  }

  const density = readParam(input, 'density')
  if (density) {
    if (
      (density === 'compact' || density === 'comfortable') &&
      (!resource || resource.capabilities.density)
    )
      state.density = density
    else
      fail(
        'density',
        'views/invalid-display-param',
        'Invalid density.',
        density
      )
  }
  const wrapText = readParam(input, 'wrapText')
  if (wrapText) {
    if (wrapText === 'true' || wrapText === 'false')
      state.wrapText = wrapText === 'true'
    else
      fail(
        'wrapText',
        'views/invalid-display-param',
        'Invalid wrap setting.',
        wrapText
      )
  }
  const layout = readParam(input, 'layout')
  if (layout) {
    const parsed = viewLayoutSchema.safeParse(layout)
    if (parsed.success && (!resource || resource.layoutSet.has(parsed.data)))
      state.layout = parsed.data
    else
      fail('layout', 'views/invalid-display-param', 'Invalid layout.', layout)
  }
  return errors.length > 0 ? { state: null, errors } : { state, errors }
}
