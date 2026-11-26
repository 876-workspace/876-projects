export function resolveInviteUrl(
  invite: { url?: string | null; token?: string | null },
  origin: string
): string | null {
  if (invite.url) return invite.url
  if (invite.token)
    return `${origin.replace(/\/+$/, '')}/invite/${encodeURIComponent(invite.token)}`
  return null
}
