import type { NextFunction, Request, Response } from 'express'

import {
  CLIENT_CONTRACT_HEADER,
  CLIENT_NAME_HEADER,
  CLIENT_REVISION_HEADER,
  CLIENT_STATUS_HEADER,
  MIN_CLIENT_CONTRACT_HEADER,
  MIN_SUPPORTED_CLIENT_CONTRACT,
  evaluateClientCompatibility,
  parseClientContract,
  parseClientHeader,
} from '@876/projects/client-compat'

import { getLogger } from '../../platform/logger.js'
import { getError } from '../errors.js'
import { toClientError } from '../result.js'

const log = getLogger('http')

/** Header values are untrusted: bound and strip them before they are echoed. */
function label(value: string | undefined): string | undefined {
  const cleaned = value?.replace(/[^\w.@/+-]/g, '').slice(0, 64)
  return cleaned ? cleaned : undefined
}

export type ClientCompatibilityOptions = {
  minContract?: number
  minRevision?: string | null
}

/**
 * Rejects agent clients older than the supported contract range with an
 * actionable `projects/client-outdated` error instead of letting them fail
 * to parse newer responses as `projects/invalid-response`.
 *
 * Clients that send no contract (browser, CLI, integrations) are served and
 * marked `unidentified` on the response. Every response advertises the
 * minimum supported contract so clients and `doctor` can compare.
 */
export function clientCompatibility(
  minOrOptions?: number | ClientCompatibilityOptions
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const envMinContract = parseClientContract(
      process.env.PROJECTS_MIN_CLIENT_CONTRACT
    )
    const minContract =
      typeof minOrOptions === 'number'
        ? minOrOptions
        : (minOrOptions?.minContract ??
          envMinContract ??
          MIN_SUPPORTED_CLIENT_CONTRACT)
    const minRevision =
      typeof minOrOptions === 'object' && minOrOptions !== null
        ? (minOrOptions.minRevision ?? null)
        : (label(process.env.PROJECTS_MIN_CLIENT_REVISION) ?? null)

    res.setHeader(MIN_CLIENT_CONTRACT_HEADER, String(minContract))
    const contract = parseClientContract(req.header(CLIENT_CONTRACT_HEADER))
    const rawName = label(req.header(CLIENT_NAME_HEADER))
    const parsedHeader = parseClientHeader(rawName)
    const name = label(parsedHeader.name ?? rawName)
    const revision =
      label(req.header(CLIENT_REVISION_HEADER)) ??
      label(parsedHeader.revision)
    const result = evaluateClientCompatibility(
      {
        contract,
        ...(name ? { name } : {}),
        ...(revision ? { revision } : {}),
      },
      minContract,
      minRevision
    )
    res.setHeader(CLIENT_STATUS_HEADER, result.status)
    // Health stays readable so stale clients and `doctor` can diagnose themselves.
    if (result.status !== 'unsupported' || req.path === '/health') return next()

    const contractOutdated = contract !== null && contract < minContract
    const minimum = contractOutdated ? minContract : (minRevision ?? minContract)
    const received = contractOutdated
      ? contract
      : (revision ?? contract ?? name ?? 'unknown')

    log.warn(
      {
        client: name,
        revision,
        contract,
        minContract,
        minRevision,
        path: req.path,
      },
      'client_outdated'
    )
    const error = getError('projects/client-outdated', {
      details: {
        minimum,
        received,
        clientContract: contract,
        minContract,
        ...(minRevision ? { minRevision } : {}),
        ...(revision ? { revision } : {}),
      },
    })
    res.status(error.httpStatus).json({
      data: null,
      error: toClientError({
        ...error,
        message: result.message,
      }),
    })
  }
}
