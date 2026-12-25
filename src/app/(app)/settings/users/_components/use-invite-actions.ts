'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { UserListRow } from '@876/projects/contracts'

type InviteResponse = {
  data: { email: string; url?: string | null } | null
  error: { code: string; message: string } | null
}

export type InviteNotice = {
  tone: 'info' | 'negative'
  message: string
  /** The link to hand on, when one was made or found. */
  url?: string
}

async function copyText(text: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText)
    return false
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

const inviteUrl = (id: string, suffix = '') =>
  `/api/settings/users/invites/${encodeURIComponent(id)}${suffix}`

async function send(
  path: string,
  method: string
): Promise<{ ok: boolean; body: InviteResponse | null }> {
  const response = await fetch(path, { method })
  const body = (await response
    .json()
    .catch(() => null)) as InviteResponse | null
  return { ok: response.ok, body }
}

/** What can be done with an open invitation, and what came of it. */
export function useInviteActions() {
  const router = useRouter()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [notice, setNotice] = useState<InviteNotice | null>(null)

  const fail = (message: string) => setNotice({ tone: 'negative', message })

  async function share(url: string, email: string, fresh: boolean) {
    const copied = await copyText(url)
    const link = fresh ? 'Fresh invitation link' : 'Invitation link'
    const note = fresh ? ' Previous links no longer work.' : ''
    setNotice({
      tone: 'info',
      message: `${link} ${copied ? 'copied' : 'ready'} for ${email}.${note}`,
      url,
    })
  }

  return {
    busyId,
    notice,
    copy: (url: string) => void copyText(url),
    async copyLink(invite: UserListRow) {
      const email = invite.email ?? ''
      setNotice(null)
      if (invite.inviteUrl) return share(invite.inviteUrl, email, false)
      setBusyId(invite.id)
      const { ok, body } = await send(inviteUrl(invite.id, '/link'), 'POST')
      setBusyId(null)
      if (!ok || !body?.data?.url)
        return fail(
          body?.error?.message ??
            "We couldn't create the invitation link. Try again."
        )
      await share(body.data.url, email, true)
      router.refresh()
    },
    async resend(invite: UserListRow) {
      setBusyId(invite.id)
      setNotice(null)
      const { ok, body } = await send(inviteUrl(invite.id, '/resend'), 'POST')
      setBusyId(null)
      if (!ok || !body?.data)
        return fail(body?.error?.message ?? 'Could not resend the invitation.')
      setNotice({
        tone: 'info',
        message: `Fresh invitation issued for ${body.data.email}.`,
        url: body.data.url ?? undefined,
      })
      router.refresh()
    },
    async cancel(invite: UserListRow) {
      setBusyId(invite.id)
      setNotice(null)
      const { ok, body } = await send(inviteUrl(invite.id), 'DELETE')
      setBusyId(null)
      if (!ok)
        return fail(body?.error?.message ?? 'Could not cancel the invitation.')
      setNotice({
        tone: 'info',
        message: `Invitation canceled for ${invite.email}.`,
      })
      router.refresh()
    },
  }
}

export type InviteActions = ReturnType<typeof useInviteActions>
