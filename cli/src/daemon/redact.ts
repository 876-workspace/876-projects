/** Remove credential patterns and known secrets before diagnostic text leaves the machine. */
export function redactSecrets(
  text: string,
  secretValues: Iterable<string> = []
): string {
  let out = text.replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '')
  for (const value of secretValues) {
    if (value && value.length >= 6) out = out.split(value).join('[redacted]')
  }
  return out
    .replace(
      /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g,
      '[redacted private key]'
    )
    .replace(/((?:set-cookie|cookie)\s*:\s*)[^\r\n]*/gi, '$1[redacted]')
    .replace(/((?:Bearer|Basic)\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1[redacted]')
    .replace(
      /((?:token|secret|password|credential|api[_-]?key|authorization|cookie)[A-Za-z0-9_]*["']?\s*[:=]\s*["']?)(?!(?:Bearer|Basic)\b|\[redacted\])[^\s"',;]{6,}/gi,
      '$1[redacted]'
    )
    .replace(
      /(?<![\w-])(?:sk-(?:ant-|proj-)?[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{12,}|github_pat_[A-Za-z0-9_]{12,}|pjdt_[A-Za-z0-9_-]{16,}|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,})/g,
      '[redacted]'
    )
}
