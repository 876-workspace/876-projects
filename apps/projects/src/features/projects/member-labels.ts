import 'server-only'

import { cache } from 'react'

import { getWorkspace } from '@/lib/clients/workspace'

type MemberLabelResult = {
  avatars?: Readonly<Record<string, string | null>>
  labels: Readonly<Record<string, string>>
  error: { code: string; message: string } | null
}

export const loadMemberLabels = cache(
  async (orgId: string): Promise<MemberLabelResult> => {
    const workspace = await getWorkspace()
    const result = await workspace.members.list(orgId)
    if (result.error) return { labels: {}, error: result.error }

    const labels = Object.fromEntries(
      (result.data?.data ?? []).map((member) => {
        const name =
          [member.first_name, member.last_name].filter(Boolean).join(' ') ||
          member.email ||
          member.user_id

        return [member.user_id, name]
      })
    )

    const avatars = Object.fromEntries(
      (result.data?.data ?? []).map((member) => [
        member.user_id,
        'avatar' in member && typeof member.avatar === 'string'
          ? member.avatar
          : null,
      ])
    )
    return { labels, avatars, error: null }
  }
)
