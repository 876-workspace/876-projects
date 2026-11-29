import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import type { NextRequest } from 'next/server'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
export const runtime='nodejs'
type Context={params:Promise<{projectId:string}>}
const roleSchema = z
  .enum(['lead', 'editor', 'member', 'viewer'])
  .transform((role): 'lead' | 'editor' | 'viewer' =>
    role === 'member' ? 'editor' : role
  )
const inputSchema = z.strictObject({
  membershipId: z.string().trim().min(1),
  role: roleSchema.default('editor'),
})
function status(code?:string):400|403|404|409|422|502|503{if(code==='projects/forbidden')return 403;if(code==='projects/project-not-found'||code==='projects/project-collaborator-not-found')return 404;if(code==='projects/project-lead-collaborator-required')return 409;if(code==='projects/identity-unavailable')return 503;if(code?.startsWith('projects/'))return 400;return 502}
export async function GET(_request:Request,{params}:Context){const auth=await requireApiAccess({module:'projects',permission:'projects.view'});if(auth.response)return auth.response;const[{projectId},membershipId]=await Promise.all([params,resolveTeamActorMembershipId(auth.orgId,auth.userId)]);if(!membershipId)return apiJson({error:'Your organization Membership could not be verified.'},{status:503});const result=await projects.projectCollaborators.list(auth.orgId,projectId,{actorMembershipId:membershipId});if(result.error||!result.data)return apiJson({error:result.error?.message??'Collaborators could not be loaded.'},{status:status(result.error?.code)});return apiJson({data:result.data.data})}
export async function POST(request:NextRequest,{params}:Context){const auth=await requireApiAccess({module:'projects',permission:'projects.edit'});if(auth.response)return auth.response;const parsed=inputSchema.safeParse(await request.json().catch(()=>null));if(!parsed.success)return apiJson({error:'Choose a valid Project collaborator.'},{status:422});const[{projectId},membershipId]=await Promise.all([params,resolveTeamActorMembershipId(auth.orgId,auth.userId)]);if(!membershipId)return apiJson({error:'Your organization Membership could not be verified.'},{status:503});const result=await projects.projectCollaborators.add(auth.orgId,projectId,parsed.data,{actorMembershipId:membershipId});if(result.error||!result.data)return apiJson({error:result.error?.message??'Collaborator could not be added.'},{status:status(result.error?.code)});return apiJson({data:result.data},{status:201})}
