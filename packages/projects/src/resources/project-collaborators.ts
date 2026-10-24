import 'server-only'
import { z } from 'zod'
import { request } from '../request'
import { createListSchema } from '../list-schema'
import type { Runtime } from '../runtime'
import type { TeamRequestOptions } from './teams'

const collaboratorSchema=z.object({object:z.literal('projects.project-collaborator'),id:z.string(),tenantId:z.string(),projectId:z.string(),membershipId:z.string(),role:z.enum(['lead','editor','viewer']),createdAt:z.number()})
export type ProjectCollaborator= z.infer<typeof collaboratorSchema>
export function createProjectCollaboratorsResource(runtime:Runtime){
 const root=(organizationId:string,projectId:string)=>`/v1/organizations/${encodeURIComponent(organizationId)}/projects/${encodeURIComponent(projectId)}/collaborators`
 const context=(options:TeamRequestOptions)=>({signal:options.signal,headers:options.actorMembershipId?{'x-actor-membership-id':options.actorMembershipId}:undefined})
 return {
  list(organizationId:string,projectId:string,options:TeamRequestOptions={}){return request(runtime,{method:'GET',path:root(organizationId,projectId),...context(options)},createListSchema(collaboratorSchema))},
  add(organizationId:string,projectId:string,input:{membershipId:string;role?:'lead'|'editor'|'viewer'},options:TeamRequestOptions={}){return request(runtime,{method:'POST',path:root(organizationId,projectId),body:input,...context(options)},collaboratorSchema)},
  updateRole(organizationId:string,projectId:string,membershipId:string,role:'lead'|'editor'|'viewer',options:TeamRequestOptions={}){return request(runtime,{method:'PATCH',path:`${root(organizationId,projectId)}/${encodeURIComponent(membershipId)}`,body:{role},...context(options)},collaboratorSchema)},
  remove(organizationId:string,projectId:string,membershipId:string,options:TeamRequestOptions={}){return request(runtime,{method:'DELETE',path:`${root(organizationId,projectId)}/${encodeURIComponent(membershipId)}`,...context(options)},z.object({object:z.literal('projects.project-collaborator'),id:z.string(),deleted:z.literal(true)}))},
 }
}
