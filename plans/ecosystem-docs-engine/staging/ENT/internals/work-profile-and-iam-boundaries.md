---
title: Work profile, IAM group, and access policy data boundaries
summary: Core database models, allowed vs forbidden work-profile fields, HR projection authority, and IAM group policy contracts for 876 Enterprise.
layer: internals
kind: data-model
sources:
  - apps/api/prisma/schema/employee-profile.prisma
  - apps/api/prisma/schema/org-department.prisma
  - apps/api/prisma/schema/org-position.prisma
  - apps/api/prisma/schema/employee-number-policy.prisma
  - apps/api/prisma/schema/org-group.prisma
  - apps/api/prisma/schema/org-access-policy.prisma
  - apps/api/src/modules/organizations/structure.service.ts
  - apps/api/src/modules/organizations/employee-number-format.ts
  - apps/api/src/modules/groups/groups.service.ts
  - apps/api/src/modules/access-policies/access-policies.service.ts
replaces:
  - /root/projects/876/docs/architecture/030-account-enterprise-hr-ownership.md
---

# Work profile, IAM group, and access policy data boundaries

Enterprise directory records and IAM governance tables are owned by Core `apps/api`. Every concern has one system of record; external services reference users, organizations, and memberships only by opaque IDs.

## The EmployeeProfile entity

{% entity name="EmployeeProfile" entityKey="data-model:apps/api/EmployeeProfile" kind="data-model" owner="apps/api" %}
Directory record for one organization membership answering where the member sits in the organization. Strictly directory data, never an HCM record.

{% attribute name="id" type="string" required=true %}
Primary key.
{% /attribute %}

{% attribute name="membershipId" type="string" required=true %}
Unique foreign key to `memberships.id` (cascades on delete).
{% /attribute %}

{% attribute name="organizationId" type="string" required=true %}
Owning organization ID.
{% /attribute %}

{% attribute name="employeeNumber" type="string" nullable=true %}
Optional string identifier unique per organization (`(organization_id, employee_number)`). Preserves leading zeros and prefixes.
{% /attribute %}

{% attribute name="departmentId" type="string" nullable=true %}
Optional reference to `org_departments.id`.
{% /attribute %}

{% attribute name="positionId" type="string" nullable=true %}
Optional reference to `org_positions.id`.
{% /attribute %}

{% attribute name="locationId" type="string" nullable=true %}
Optional reference to `org_locations.id`.
{% /attribute %}

{% attribute name="managerMembershipId" type="string" nullable=true %}
Optional reporting-line reference to another `memberships.id`.
{% /attribute %}

{% attribute name="jobTitle" type="string" nullable=true %}
Display title for directory listings.
{% /attribute %}

{% attribute name="employmentType" type="string" nullable=true %}
Directory employment classification (for example full-time, contractor).
{% /attribute %}

{% attribute name="employmentStatus" type="string" required=true default="active" %}
Directory status string.
{% /attribute %}

{% attribute name="managedBy" type="enum" required=true default="enterprise" %}
Source of write authority for directory fields (`CHECK (managed_by IN ('enterprise', 'hr'))`).

  {% enum-value value="enterprise" default=true %}Enterprise admins maintain directory fields directly.{% /enum-value %}
  {% enum-value value="hr" %}HR-projected fields are read-only in Enterprise and update only through idempotent HR projections.{% /enum-value %}
{% /attribute %}

{% attribute name="hrWorkerId" type="string" nullable=true secondary=true %}
Opaque worker ID linking an HR projection back to the external workforce service.
{% /attribute %}

{% attribute name="sourceSystem" type="string" nullable=true secondary=true %}
Provenance system name for projected records.
{% /attribute %}

{% attribute name="sourceRevision" type="BigInt" nullable=true secondary=true %}
Monotonic source revision for idempotent projection ordering.
{% /attribute %}

{% attribute name="sourceUpdatedAt" type="BigInt" nullable=true secondary=true %}
Source update epoch timestamp.
{% /attribute %}

{% attribute name="managedByChangedAt" type="BigInt" nullable=true secondary=true %}
Timestamp when authority switched between `enterprise` and `hr`.
{% /attribute %}

{% attribute name="workLocationText" type="string" nullable=true secondary=true %}
Free-text work location fallback when no structured `locationId` is set.
{% /attribute %}

{% attribute name="division" type="string" nullable=true secondary=true %}
Optional organizational division label.
{% /attribute %}

{% attribute name="costCenter" type="string" nullable=true secondary=true %}
Optional cost center code.
{% /attribute %}

{% attribute name="workEmail" type="string" nullable=true secondary=true %}
Directory work email address.
{% /attribute %}

{% attribute name="workPhone" type="string" nullable=true secondary=true %}
Directory work telephone number.
{% /attribute %}

{% attribute name="startDate" type="BigInt" nullable=true secondary=true %}
Work start epoch timestamp.
{% /attribute %}

{% attribute name="endDate" type="BigInt" nullable=true secondary=true %}
Work end epoch timestamp.
{% /attribute %}

{% attribute name="metadata" type="Json" nullable=true secondary=true %}
Extensible directory metadata. Must never hold forbidden HCM data.
{% /attribute %}

{% source path="apps/api/prisma/schema/employee-profile.prisma" symbol="EmployeeProfile" role="owner" /%}
{% /entity %}

## Forbidden HCM boundary

{% rule id="ent-no-hcm-in-work-profile" name="No HCM data in employee_profiles" status="specified" %}
Residential addresses, emergency contacts, education, previous employers, compensation, payroll, leave balances, medical records, and HR documents must never be stored in `employee_profiles` columns or its `metadata` JSON.
{% source path="apps/api/prisma/schema/employee-profile.prisma" symbol="EmployeeProfile" role="owner" /%}
{% decision id="ADR-030" status="accepted" /%}
{% /rule %}

## Ownership matrix across Core tables

| Concern | Table | Primary writers | Access / IAM effect |
| --- | --- | --- | --- |
| User / Account | `users`, `user_identifications` | Core identity API; Console platform operators | Global identity only |
| Organization | `organizations` | Core identity API (Enterprise routes, Console provisioning) | Tenant root |
| Membership | `memberships` | Core identity API (invites, membership routes) | Digital org participation |
| Organization role | `organization_roles` | Core identity API under org governance | Org-level governance permissions |
| App assignment / role | `app_assignments`, `app_roles` | `apps:assign` holders or internal principals | Direct app access (explicit denies win) |
| Department / org unit | `org_departments` | Enterprise admins; HR projection when `managed_by = hr` | None (not an IAM group) |
| Position catalog | `org_positions` | Enterprise admins | None (grants no permissions) |
| Work profile | `employee_profiles` | Enterprise admins; HR projection when `managed_by = hr` | None (directory metadata only; read by access policies) |
| Employee-number policy | `employee_number_policies` | Enterprise admins (off by default; padding 0–12) | Generates formatted string numbers when enabled |
| IAM group & group app access | `org_groups`, `org_group_members`, `org_group_app_assignments` | Enterprise admins; policy reconciler for policy-sourced members | Confers app access via explicit group app assignments |
| Access policy | `org_access_policies` | Enterprise admins | Keeps target IAM group membership synced with directory rules only |

## HR projection and no-synchronous-dependency contract

{% rule id="ent-no-sync-hr-reads" name="Directory reads stay inside Core" status="specified" %}
Enterprise and product apps read Core directory tables only and never call an external HR service synchronously. Disabling HR leaves the last projected profile intact and flips `managed_by` back to `enterprise`.
{% source path="apps/api/src/modules/organizations/structure.service.ts" role="owner" /%}
{% decision id="ADR-030" status="accepted" /%}
{% /rule %}

## Used by

{% used-by targets=["guide:ENT/enterprise-directory-ownership"] %}
- 876 Enterprise directory pages (`apps/enterprise/src/app/[slug]/members/`, `departments/`, `positions/`, `locations/`, `groups/`, `access-policies/`).
- Core access resolution evaluating `OrgGroupAppAssignment` alongside direct `AppAssignment` grants and denies.
{% /used-by %}

## Implementation and decisions

{% source path="apps/api/prisma/schema/employee-profile.prisma" symbol="EmployeeProfile" role="owner" /%}
{% source path="apps/api/prisma/schema/org-department.prisma" symbol="OrgDepartment" role="owner" /%}
{% source path="apps/api/prisma/schema/org-position.prisma" symbol="OrgPosition" role="owner" /%}
{% source path="apps/api/prisma/schema/employee-number-policy.prisma" symbol="EmployeeNumberPolicy" role="owner" /%}
{% source path="apps/api/prisma/schema/org-group.prisma" symbol="OrgGroup" role="owner" /%}
{% source path="apps/api/prisma/schema/org-access-policy.prisma" symbol="OrgAccessPolicy" role="owner" /%}
{% source path="apps/api/src/modules/organizations/structure.service.ts" role="owner" /%}
{% source path="apps/api/src/modules/organizations/employee-number-format.ts" role="owner" /%}
{% source path="apps/api/src/modules/groups/groups.service.ts" role="owner" /%}
{% source path="apps/api/src/modules/access-policies/access-policies.service.ts" role="owner" /%}
{% decision id="ADR-030" summary="Account, Enterprise, HR, Careers & Core Identity Ownership" status="accepted" /%}
