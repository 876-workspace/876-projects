import { localIdentityRepository as repository } from './local.repository.js'
import { localFailure, localSuccess } from '../local-result.js'

export const LOCAL_APP_ID = 'projects-local'
const page = (data: unknown[], url: string) => ({ object: 'list', data, has_more: false, total_count: data.length, url })

/** In-process SDK transport: never uses the supplied network transport or credentials. */
export const localDirectoryFetch: typeof fetch = async (input) => {
  const url = new URL(String(input))
  const path = url.pathname
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent)
  const organizationId = parts[0] === 'organizations' ? parts[1] :
    url.searchParams.get('organization_id') ?? url.searchParams.get('organizationId') ?? ''
  const respond = (data: unknown) => Response.json(localSuccess(data))
  const missing = (code: string) => Response.json(localFailure(code), { status: 404 })
  if (parts[0] === 'users' && parts[1] === 'by-workos-id') return missing('user/not-found')
  if (parts[0] === 'users' && parts.length === 2) {
    const user = await repository.user(parts[1]!)
    if (!user?.active) return missing('user/not-found')
    return respond({ id: user.id, email: user.email, first_name: user.name, last_name: null,
      workos_user_id: '', avatar: null, avatar_file_id: null, role: null, permissions: null, status: 'active', banned: false })
  }
  const org = organizationId ? await repository.organization(organizationId) : null
  if (!org?.active) return missing('organization/not-found')
  if (path === '/memberships' || parts[2] === 'app-memberships') {
    const rows = await repository.memberships(organizationId, url.searchParams.get('user_id') ?? undefined)
    const records = rows.map((row) => ({ object: 'membership', id: row.id, organization_id: organizationId,
      user_id: row.userId, role: row.role, role_id: null, status: row.active && row.user.active ? 'active' : 'inactive',
      member_type: row.memberType, created_at: 0, updated_at: 0,
      ...(parts[2] === 'app-memberships' ? { membership_id: row.id, app_slug: '876-projects',
        assigned: row.active && row.user.active, entitled: true, revoked_at: null, effective_permissions: row.permissions } : {}) }))
    const cursor = url.searchParams.get('starting_after')
    const offset = cursor ? records.findIndex((row) => row.id === cursor) + 1 : 0
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 100))
    return respond({ ...page(records.slice(offset, offset + limit), path), has_more: offset + limit < records.length })
  }
  if (path === '/features/evaluate') {
    return respond(page((await repository.flags(organizationId)).map((flag) => ({
      id: flag.key, slug: flag.key, enabled: true, name: flag.key,
    })), path))
  }
  if (path === '/modules/entitlements') {
    if (url.searchParams.get('appId') !== LOCAL_APP_ID) return missing('subscription/not-found')
    return respond(page((await repository.modules(organizationId)).map((row) => ({
      object: 'application_module', id: row.key, app_id: LOCAL_APP_ID, key: row.key, name: row.key,
      description: null, feature_id: null, feature_slug: null, status: 'active', position: 0, created_at: 0, updated_at: 0,
    })), path))
  }
  if (parts[2] === 'apps' && ((parts[3] === 'by-slug' && parts[4] === '876-projects') || parts[3] === LOCAL_APP_ID)) {
    if (parts[5] === 'resource-entitlements') return respond({ object: 'app_resource_entitlements',
      organization_id: organizationId, app_slug: '876-projects', entitlements: {
        'teams.max': null, 'teams.hierarchyDepth': null, 'teams.private': true,
        'teams.groupSync': false, 'teams.perTeamPolicy': true, 'teamspaces.private': true,
      } })
    return respond({ object: 'subscription', id: `local-${organizationId}`, organization_id: organizationId,
      app_id: LOCAL_APP_ID, app_slug: '876-projects', app_name: 'Projects', app_logo_url: null, app_kind: 'product', status: 'active',
      billing_account_id: null, provider_status: null, status_reason: null, finance_lifecycle_version: 0,
      collection_method: 'manual', billing_cycle_anchor: null, items: [], current_period_start: null, current_period_end: null,
      cancel_at: null, cancel_at_period_end: false, canceled_at: null, ended_at: null, pause_collection: null,
      trial_start: null, trial_end: null, start_date: null, default_payment_method_id: null, latest_invoice_id: null,
      pending_update: null, schedule_id: null, metadata: null, created_at: 0, updated_at: 0 })
  }
  return missing('resource/not-found')
}
