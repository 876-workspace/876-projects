import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { createDocsTeamspaceSchema } from '@876/projects/teamspaces'
import type { NextRequest } from 'next/server'
import { requireApiPermission } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

export const runtime = 'nodejs'
function status(code?: string): 400|403|404|409|422|502|503 { if(code==='projects/forbidden')return 403; if(code==='projects/not-found'||code==='projects/docs-teamspace-not-found')return 404; if(code==='projects/identity-unavailable'||code==='projects/docs-teamspace-entitlements-unavailable')return 503; if(code==='projects/team-key-taken')return 409; if(code?.startsWith('projects/docs-teamspace'))return 400; return 502 }
async function actor(orgId:string,userId:string){return resolveTeamActorMembershipId(orgId,userId)}
export async function GET(){const auth=await requireApiPermission('projects.view'); if(auth.response)return auth.response; const membershipId=await actor(auth.orgId,auth.userId); if(!membershipId)return apiJson({error:'Your organization Membership could not be verified.'},{status:503}); const result=await projects.docsTeamspaces.list(auth.orgId,{actorMembershipId:membershipId}); if(result.error||!result.data)return apiJson({error:result.error?.message??'Teamspaces could not be loaded.'},{status:status(result.error?.code)}); return apiJson({data:result.data.data})}
export async function POST(request:NextRequest){const auth=await requireApiPermission('docs.maintain');if(auth.response)return auth.response;const parsed=createDocsTeamspaceSchema.safeParse(await request.json().catch(()=>null));if(!parsed.success)return apiJson({error:'Enter valid Teamspace details.'},{status:422});const membershipId=await actor(auth.orgId,auth.userId);if(!membershipId)return apiJson({error:'Your organization Membership could not be verified.'},{status:503});const result=await projects.docsTeamspaces.create(auth.orgId,parsed.data,{actorMembershipId:membershipId});if(result.error||!result.data)return apiJson({error:result.error?.message??'Teamspace could not be created.'},{status:status(result.error?.code)});return apiJson({data:result.data},{status:201})}
