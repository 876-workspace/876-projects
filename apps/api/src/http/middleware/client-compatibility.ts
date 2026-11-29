import type { NextFunction, Request, Response } from 'express'

import {
  CLIENT_NAME_HEADER,
  CLIENT_REVISION_HEADER,
  CLIENT_STATUS_HEADER,
  CLIENT_VERSION_HEADER,
  MIN_CLIENT_VERSION,
  MIN_CLIENT_VERSION_HEADER,
  compareVersions,
  evaluateClientCompatibility,
  parseClientHeader,
  parseClientVersion,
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

/**
 * Agent session lifecycle endpoints stay callable by older MCP builds
 * (PROJ-164) so an orchestrator can still start, update, read and end its own
 * session while responses continue advertising `x-projects-client-status:
 * unsupported` and `x-projects-min-client-version`. Route auth and tenant
 * scoping still run normally.
 */
const AGENT_SESSION_LIFECYCLE_PATH =
  /^\/v1\/organizations\/[^/]+\/delivery\/agent-sessions(?:\/[^/]+(?:\/(?:update|end))?)?$/

export type ClientCompatibilityOptions = {
  minVersion?: string
  minRevision?: string | null
}

/**
 * Rejects agent clients older than the minimum supported version with an
 * actionable `projects/client-outdated` error instead of letting them fail
 * to parse newer responses as `projects/invalid-response`.
 *
 * Clients that send no version remain `unidentified` and are served. Every
 * response advertises the minimum supported version so clients and `doctor`
 * can compare.
 */
export function clientCompatibility(
  minOrOptions?: string | ClientCompatibilityOptions
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const envMinVersion = parseClientVersion(
      process.env.PROJECTS_MIN_CLIENT_VERSION
    )
    const minVersion =
      typeof minOrOptions === 'string'
        ? (parseClientVersion(minOrOptions) ?? MIN_CLIENT_VERSION)
        : (parseClientVersion(minOrOptions?.minVersion) ??
          envMinVersion ??
          MIN_CLIENT_VERSION)
    const minRevision =
      typeof minOrOptions === 'object' && minOrOptions !== null
        ? (minOrOptions.minRevision ?? null)
        : (label(process.env.PROJECTS_MIN_CLIENT_REVISION) ?? null)

    res.setHeader(MIN_CLIENT_VERSION_HEADER, minVersion)
    const rawName = label(req.header(CLIENT_NAME_HEADER))
    const parsedHeader = parseClientHeader(rawName)
    const version =
      parseClientVersion(req.header(CLIENT_VERSION_HEADER)) ??
      parseClientVersion(parsedHeader.version)
    const name = label(parsedHeader.name ?? rawName)
    const revision =
      label(req.header(CLIENT_REVISION_HEADER)) ??
      label(parsedHeader.revision)
    const result = evaluateClientCompatibility(
      {
        version,
        ...(name ? { name } : {}),
        ...(revision ? { revision } : {}),
      },
      minVersion,
      minRevision
    )
    res.setHeader(CLIENT_STATUS_HEADER, result.status)
    // Health and agent-session lifecycle routes stay callable so stale clients
    // can diagnose themselves and orchestrators can still start/manage a session.
    if (
      result.status !== 'unsupported' ||
      req.path === '/health' ||
      AGENT_SESSION_LIFECYCLE_PATH.test(req.path)
    )
      return next()

    const versionOutdated =
      version !== null && compareVersions(version, minVersion) < 0
    const minimum = versionOutdated ? minVersion : (minRevision ?? minVersion)
    const received = versionOutdated
      ? version
      : (revision ?? version ?? name ?? 'unknown')

    log.warn(
      {
        client: name,
        revision,
        version,
        minVersion,
        minRevision,
        path: req.path,
      },
      'client_outdated'
    )
    const error = getError('projects/client-outdated', {
      details: {
        minimum,
        received,
        clientVersion: version,
        minVersion,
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
