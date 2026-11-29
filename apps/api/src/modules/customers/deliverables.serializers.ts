import type { Deliverable } from '../../db/generated/prisma/client.js';
import { hashDeliverableSubject } from './kernel/hash.js';
import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
} from './kernel/timestamps.js';
import type { ApprovalDto } from './approvals.serializers.js';
import type { DeliverableStatus } from './deliverables.schemas.js';
import type {
  HostGoal,
  HostIssue,
  HostProject,
  HostRelease,
} from './host-reads.js';

export interface DeliverableProjectSummary {
  id: string;
  name: string;
  key: string;
}

export interface DeliverableGoalSummary {
  id: string;
  projectId: string;
  key: string;
  name: string;
  summary: string | null;
  description: string | null;
  status: string;
  targetDate: number | null;
  completedAt: number | null;
  clientVisible: boolean;
}

export interface DeliverableReleaseSummary {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  status: string;
  startDate: number | null;
  releaseDate: number | null;
  releasedAt: number | null;
}

export interface DeliverableReleaseIssueSummary {
  id: string;
  projectId: string | null;
  number: number;
  identifier: string;
  title: string;
  status: string;
  typeKey: string;
  goalId: string | null;
  releaseId: string | null;
}

export interface DeliverableDto {
  id: string;
  object: 'projects.deliverable';
  tenantId: string;
  engagementId: string;
  projectId: string;
  goalId: string | null;
  releaseId: string | null;
  name: string;
  description: string;
  status: DeliverableStatus;
  targetAt: number | null;
  acceptanceApprovalId: string | null;
  previewUrl: string | null;
  subjectHash: string;
  project: DeliverableProjectSummary | null;
  goal: DeliverableGoalSummary | null;
  release: DeliverableReleaseSummary | null;
  releaseIssues: DeliverableReleaseIssueSummary[];
  createdAt: number;
  updatedAt: number;
}

export interface DeliverableAcceptanceRequestDto {
  deliverable: DeliverableDto;
  approval: ApprovalDto;
}

export interface DeliverableSerializationContext {
  project?: HostProject | null;
  goal?: HostGoal | null;
  release?: HostRelease | null;
  releaseIssues?: readonly HostIssue[];
}

export function serializeDeliverableProject(
  project: HostProject | null | undefined,
): DeliverableProjectSummary | null {
  if (!project) {
    return null;
  }
  return {
    id: project.id,
    name: project.name,
    key: project.key,
  };
}

export function serializeDeliverableGoal(
  goal: HostGoal | null | undefined,
): DeliverableGoalSummary | null {
  if (!goal) {
    return null;
  }
  return {
    id: goal.id,
    projectId: goal.projectId,
    key: goal.key,
    name: goal.name,
    summary: goal.summary ?? null,
    description: goal.description ?? null,
    status: goal.status,
    targetDate: nullableFromDbUnixSeconds(goal.targetDate),
    completedAt: nullableFromDbUnixSeconds(goal.completedAt),
    clientVisible: goal.clientVisible,
  };
}

export function serializeDeliverableRelease(
  release: HostRelease | null | undefined,
): DeliverableReleaseSummary | null {
  if (!release) {
    return null;
  }
  return {
    id: release.id,
    projectId: release.projectId,
    name: release.name,
    description: release.description ?? null,
    status: release.status,
    startDate: nullableFromDbUnixSeconds(release.startDate),
    releaseDate: nullableFromDbUnixSeconds(release.releaseDate),
    releasedAt: nullableFromDbUnixSeconds(release.releasedAt),
  };
}

export function serializeDeliverableReleaseIssue(
  issue: HostIssue,
): DeliverableReleaseIssueSummary {
  return {
    id: issue.id,
    projectId: issue.projectId ?? null,
    number: issue.number,
    identifier: issue.identifier,
    title: issue.title,
    status: issue.status,
    typeKey: issue.typeKey,
    goalId: issue.goalId ?? null,
    releaseId: issue.releaseId ?? null,
  };
}

export function computeDeliverableHash(
  row: Pick<
    Deliverable,
    | 'id'
    | 'engagementId'
    | 'projectId'
    | 'goalId'
    | 'releaseId'
    | 'name'
    | 'description'
    | 'targetAt'
    | 'previewUrl'
  >,
  releaseIssues: readonly Pick<HostIssue, 'identifier'>[] = [],
): string {
  return hashDeliverableSubject({
    id: row.id,
    engagementId: row.engagementId,
    projectId: row.projectId,
    goalId: row.goalId,
    releaseId: row.releaseId,
    name: row.name,
    description: row.description,
    targetAt: row.targetAt,
    previewUrl: row.previewUrl,
    releaseIssueIdentifiers: releaseIssues.map((issue) => issue.identifier),
  });
}

export function serializeDeliverable(
  row: Deliverable,
  context?: DeliverableSerializationContext,
): DeliverableDto {
  const releaseIssues = context?.releaseIssues ?? [];

  return {
    id: row.id,
    object: 'projects.deliverable',
    tenantId: row.tenantId,
    engagementId: row.engagementId,
    projectId: row.projectId,
    goalId: row.goalId ?? null,
    releaseId: row.releaseId ?? null,
    name: row.name,
    description: row.description,
    status: row.status as DeliverableStatus,
    targetAt: nullableFromDbUnixSeconds(row.targetAt),
    acceptanceApprovalId: row.acceptanceApprovalId ?? null,
    previewUrl: row.previewUrl ?? null,
    subjectHash: computeDeliverableHash(row, releaseIssues),
    project: serializeDeliverableProject(context?.project),
    goal: serializeDeliverableGoal(context?.goal),
    release: serializeDeliverableRelease(context?.release),
    releaseIssues: releaseIssues.map(serializeDeliverableReleaseIssue),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  };
}
