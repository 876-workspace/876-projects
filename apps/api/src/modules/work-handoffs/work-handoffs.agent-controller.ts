import type { Request, Response } from 'express'
import { canonicalExternalPullRequest } from '@876/projects/contracts'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { handoffAgent } from './work-handoffs.agent-auth.js'
import * as service from './work-handoffs.agent-service.js'

const MESSAGE_MAX = 500
const RESULTS = ['completed', 'partial', 'failed'] as const

/** Answers name what to send. They never repeat what was sent. */
function invalid(res: Response, message: string) {
  return sendProjectsError(res, 'projects/invalid-request', { message })
}

/** The item number in the path; 0, which no item has, for anything else. */
function position(req: Request): number {
  const value = String(req.params.item)
  return /^[1-9]\d{0,3}$/.test(value) ? Number(value) : 0
}

function sendMarkdown(res: Response, text: string) {
  return res.type('text/markdown; charset=utf-8').send(text)
}

export async function readHandoff(_req: Request, res: Response) {
  return sendProjectsResult(res, await service.readHandoff(handoffAgent(res)))
}

export async function readBrief(req: Request, res: Response) {
  const brief = await service.readBrief(handoffAgent(res), position(req))
  if (brief.error !== null) return sendProjectsResult(res, brief)
  return sendMarkdown(res, brief.data)
}

export async function readDecisions(_req: Request, res: Response) {
  return sendMarkdown(res, await service.readDecisions(handoffAgent(res)))
}

export async function start(req: Request, res: Response) {
  return sendProjectsResult(
    res,
    await service.startHandoffItem(handoffAgent(res), position(req))
  )
}

export function report(status: 'working' | 'blocked') {
  return async (req: Request, res: Response) => {
    const message = readMessage(req)
    if (!message)
      return invalid(
        res,
        `Send {"message":"…"} with 1 to ${MESSAGE_MAX} characters and Content-Type: application/json.`
      )
    return sendProjectsResult(
      res,
      await service.reportHandoffItem(
        handoffAgent(res),
        position(req),
        status,
        message
      )
    )
  }
}

/** One line of 1 to 500 characters, or null. */
function readMessage(req: Request): string | null {
  const body: unknown = req.is('application/json') ? req.body : null
  const value = (body as { message?: unknown } | null)?.message
  if (typeof value !== 'string') return null
  const message = value.replaceAll('\0', '').replace(/\s+/g, ' ').trim()
  return message && message.length <= MESSAGE_MAX ? message : null
}

export async function finish(req: Request, res: Response) {
  if (!req.is('text/markdown') || typeof req.body !== 'string')
    return invalid(
      res,
      'Send the report as the request body with Content-Type: text/markdown.'
    )
  const text = req.body.replaceAll('\0', '')
  if (!text.trim()) return invalid(res, 'The report is empty. Send its text.')
  const { result = 'completed', pullRequest } = req.query
  const known = RESULTS.find((name) => name === result)
  if (!known) return invalid(res, 'Set result to completed, partial or failed.')
  const pullRequestUrl =
    typeof pullRequest === 'string'
      ? canonicalExternalPullRequest(pullRequest)
      : null
  if (pullRequest !== undefined && !pullRequestUrl)
    return invalid(
      res,
      'Set pullRequest to a pull request address such as https://github.com/owner/repository/pull/1, or leave it out.'
    )
  return sendProjectsResult(
    res,
    await service.finishHandoffItem(handoffAgent(res), position(req), {
      report: text,
      result: known,
      pullRequestUrl,
    })
  )
}
