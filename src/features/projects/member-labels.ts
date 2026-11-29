import 'server-only'

import { cache } from 'react'

import { getWorkspace } from '@/lib/clients/workspace'
import { memberDisplayName } from '@/lib/people/display'

type MemberLabelResult = {
  memberOptions?: ReadonlyArray<{ userId: string; label: string }>
  avatars?: Readonly<Record<string, string | null>>
  labels: Readonly<Record<string, string>>
  error: { code: string; message: string } | null
}

export const loadMemberLabels = cache(
  async (orgId: string): Promise<MemberLabelResult> => {
    const workspace = await getWorkspace()
    const result = await workspace.members.list(orgId)
    if (result.error) return { labels: {}, error: result.error }

    // Keyed by both user ID and membership ID: older records reference the
    // user, newer ones (leads, collaborators) the organization membership.
    const labels = Object.fromEntries(
      (result.data?.data ?? []).flatMap((member) => {
        const name = memberDisplayName(member)
        return [
          [member.user_id, name],
          [member.id, name],
        ]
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
    return {
      labels,
      avatars,
      memberOptions: (result.data?.data ?? []).map((member) => ({
        userId: member.user_id,
        label: memberDisplayName(member),
      })),
      error: null,
    }
  }
)
