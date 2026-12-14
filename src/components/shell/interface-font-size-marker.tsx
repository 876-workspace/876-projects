import 'server-only'

import { readInterfaceFontSize } from '@/lib/personalization/interface-font-size'

export async function InterfaceFontSizeMarker({
  orgId,
  userId,
}: {
  orgId: string
  userId: string
}) {
  try {
    const { data } = await readInterfaceFontSize(orgId, userId)
    return data && data.value !== 'standard' ? (
      <span hidden aria-hidden="true" data-projects-font-size={data.value} />
    ) : null
  } catch {
    // A preference service failure should never block navigation or sign-in.
    return null
  }
}
