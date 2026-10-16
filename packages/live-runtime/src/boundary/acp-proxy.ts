/**
 * ACP mediation spike (§10.2): the 876 ACP proxy acts as the ACP *client* —
 * it spawns an ACP-speaking agent as a subprocess (JSON-RPC 2.0 over
 * line-delimited stdio) and mediates every sensitive agent→client request
 * through Live admission before answering or forwarding it.
 *
 * Mediated methods (grounded in the ACP v1 surface, Zed 2025):
 * - session/request_permission — agent asks to do something sensitive
 * - fs/write_text_file — agent writes through the client filesystem
 * - terminal/create — agent runs a command through the client terminal
 * Read-only capability calls (fs/read_text_file, terminal/output, ...)
 * pass through; everything else passes through untouched.
 *
 * Denied calls get a JSON-RPC error response (fail closed); malformed
 * frames on mediated paths are errors, never forwards. Hold-and-heal is
 * a product step on top (poll admission, then release); the spike proves
 * check → allow/deny routing.
 *
 * Proven against a fake ACP agent (in-memory streams). End-to-end with a
 * real ACP harness binary is specified but unexecuted — no ACP harness
 * was available in this environment, so this path stays uncertified.
 */

export type AcpAdmissionPort = {
  check(call: {
    method: string
    sessionId: string
    params: unknown
  }): Promise<
    | { admitted: boolean; reason?: string }
    | { admitted: boolean; reasonCode?: string }
  >
}

/** Methods the proxy admission-checks instead of blindly forwarding. */
const MEDIATED = new Set([
  'session/request_permission',
  'fs/write_text_file',
  'terminal/create',
])

export type AcpFrame = {
  jsonrpc: '2.0'
  id?: string | number | null
  method?: string
  params?: unknown
  result?: unknown
  error?: { code: number; message: string }
}

export function parseAcpFrame(line: string): AcpFrame | null {
  let value: unknown
  try {
    value = JSON.parse(line)
  } catch {
    return null
  }
  if (typeof value !== 'object' || value === null) return null
  const record = value as Record<string, unknown>
  if (record['jsonrpc'] !== '2.0') return null
  return record as unknown as AcpFrame
}

function errorFrame(
  id: string | number | null | undefined,
  code: number,
  message: string
): string {
  return `${JSON.stringify({ jsonrpc: '2.0', id: id ?? null, error: { code, message } })}\n`
}

export type AcpProxyOptions = {
  /** Native session the proxied agent acts for (exact binding). */
  sessionId: string
  admission: AcpAdmissionPort
  /**
   * Handles non-mediated traffic (real client capabilities, agent
   * notifications). Returns the response frame to send back, or null to
   * send nothing (notifications).
   */
  passthrough: (frame: AcpFrame) => Promise<string | null>
  /** Deny reason prefix for admission errors. */
  denyPrefix?: string
}

export class AcpAdmissionProxy {
  private readonly sessionId: string
  private readonly admission: AcpAdmissionPort
  private readonly passthrough: (frame: AcpFrame) => Promise<string | null>
  private readonly denyPrefix: string
  /** Methods the proxy mediated (method -> allow/deny counts). */
  readonly mediated: Record<string, { allowed: number; denied: number }> = {}

  constructor(options: AcpProxyOptions) {
    this.sessionId = options.sessionId
    this.admission = options.admission
    this.passthrough = options.passthrough
    this.denyPrefix = options.denyPrefix ?? '876 Live admission'
  }

  private count(method: string, allowed: boolean): void {
    const entry = this.mediated[method] ?? { allowed: 0, denied: 0 }
    if (allowed) entry.allowed += 1
    else entry.denied += 1
    this.mediated[method] = entry
  }

  /**
   * Route one agent→client line. Returns the line(s) to write back to the
   * agent, or null when the frame needs no response.
   */
  async route(line: string): Promise<string | null> {
    const frame = parseAcpFrame(line)
    if (!frame) return errorFrame(null, -32700, 'parse error')
    if (typeof frame.method !== 'string') return this.passthrough(frame)
    if (!MEDIATED.has(frame.method)) return this.passthrough(frame)
    // Mediated methods require an id — without one there is nobody to
    // answer, so the call cannot proceed.
    if (frame.id === undefined || frame.id === null)
      return errorFrame(null, -32600, 'mediated ACP call requires an id')
    let verdict: { admitted: boolean; reason?: string; reasonCode?: string }
    try {
      verdict = await this.admission.check({
        method: frame.method,
        sessionId: this.sessionId,
        params: frame.params ?? null,
      })
    } catch {
      this.count(frame.method, false)
      return errorFrame(
        frame.id,
        -32000,
        `${this.denyPrefix}: admission check failed; call held`
      )
    }
    if (!verdict.admitted) {
      this.count(frame.method, false)
      const reason = verdict.reason ?? verdict.reasonCode ?? 'not admitted'
      return errorFrame(
        frame.id,
        -32000,
        `${this.denyPrefix}: ${reason}; managed work is held while repair runs`
      )
    }
    this.count(frame.method, true)
    // Admitted: forward to the real capability and return its answer.
    const answer = await this.passthrough(frame)
    if (answer !== null) return answer
    return `${JSON.stringify({ jsonrpc: '2.0', id: frame.id, result: null })}\n`
  }
}
