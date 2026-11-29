import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import type { NextRequest } from 'next/server'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
export const runtime='nodejs'
type Context={params:Promise<{projectId:string;membershipId:string}>}
const roleSchema = z.strictObject({
  role: z
    .enum(['lead', 'editor', 'member', 'viewer'])
    .transform((role): 'lead' | 'editor' | 'viewer' =>
      role === 'member' ? 'editor' : role
    ),
})
function status(code?:string):400|403|404|409|502|503{if(code==='projects/forbidden')return 403;if(code==='projects/project-not-found'||code==='projects/project-collaborator-not-found')return 404;if(code==='projects/project-lead-collaborator-required')return 409;if(code==='projects/identity-unavailable')return 503;if(code?.startsWith('projects/'))return 400;return 502}
export async function PATCH(request:NextRequest,{params}:Context){const auth=await requireApiAccess({module:'projects',permission:'projects.edit'});if(auth.response)return auth.response;const parsed=roleSchema.safeParse(await request.json().catch(()=>null));if(!parsed.success)return apiJson({error:'Choose a valid collaborator role.'},{status:422});const[{projectId,membershipId},actorId]=await Promise.all([params,resolveTeamActorMembershipId(auth.orgId,auth.userId)]);if(!actorId)return apiJson({error:'Your organization Membership could not be verified.'},{status:503});const result=await projects.projectCollaborators.updateRole(auth.orgId,projectId,membershipId,parsed.data.role,{actorMembershipId:actorId});if(result.error||!result.data)return apiJson({error:result.error?.message??'Collaborator could not be updated.'},{status:status(result.error?.code)});return apiJson({data:result.data})}
export async function DELETE(_request:Request,{params}:Context){const auth=await requireApiAccess({module:'projects',permission:'projects.edit'});if(auth.response)return auth.response;const[{projectId,membershipId},actorId]=await Promise.all([params,resolveTeamActorMembershipId(auth.orgId,auth.userId)]);if(!actorId)return apiJson({error:'Your organization Membership could not be verified.'},{status:503});const result=await projects.projectCollaborators.remove(auth.orgId,projectId,membershipId,{actorMembershipId:actorId});if(result.error||!result.data)return apiJson({error:result.error?.message??'Collaborator could not be removed.'},{status:status(result.error?.code)});return apiJson({data:result.data})}
