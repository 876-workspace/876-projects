---
title: How Enterprise directory ownership works
summary: Boundaries between 876 Account identity, Enterprise directory work profiles, IAM groups, access policies, and external HR projections.
layer: guides
kind: concept
sources:
  - apps/api/prisma/schema/employee-profile.prisma
  - apps/api/prisma/schema/org-department.prisma
  - apps/api/prisma/schema/org-position.prisma
  - apps/api/prisma/schema/employee-number-policy.prisma
  - apps/api/prisma/schema/org-group.prisma
  - apps/api/prisma/schema/org-access-policy.prisma
  - apps/enterprise/src/app/[slug]/groups/page.tsx
  - apps/enterprise/src/app/[slug]/access-policies/page.tsx
replaces:
  - /root/projects/876/docs/architecture/030-account-enterprise-hr-ownership.md
---

# How Enterprise directory ownership works

876 Enterprise is the organization directory and identity governance surface. Every organization manages its members, directory structure, IAM groups, access policies, and application assignments there while keeping human-resources employment records strictly separated.

## Definition

Enterprise governs four distinct planes inside an organization:

- **Account and Membership:** A global 876 Account represents a person across the platform. An Organization Membership represents digital participation inside a specific organization, not an employment contract.
- **Directory structure and work profiles:** Departments, positions, locations, optional employee numbers, and member work profiles answer where a person sits in the organization.
- **IAM groups and access policies:** IAM groups grant application access through explicit group app assignments. Access policies keep group membership synchronized with directory attributes (such as department, position, or location) without touching app roles or permission grants directly.
- **External workforce projection (HR):** Workforce systems own employment, payroll, compensation, leave, and medical data. When enabled, a workforce system projects only the directory subset into a member's work profile through service contracts.

## Invariants

- **Worker is not User:** An HR worker record is not a 876 Account, and a 876 Account is not necessarily a worker.
- **Membership is not employment:** Organization membership models digital access to the organization, separate from employment lifecycle.
- **Application assignment is separate from both:** Holding a membership or work profile does not automatically grant access to product apps.
- **Departments are not IAM groups; positions grant no permissions:** Directory structure describes reporting and organization units. Only explicit member assignments or IAM group app assignments grant app access (and explicit per-member denies always win).
- **Policies manage group membership only:** Access policies synchronize members into or out of a target IAM group based on directory rules; they never modify roles, app assignments, grants, or denies directly.
- **Account termination is distinct from organization revocation:** Ending a global 876 Account and revoking access to a single organization have independent lifecycles.
- **Employee numbers are optional strings:** Employee numbers are stored as strings (preserving leading zeros and site prefixes), unique per organization, nullable by default, and never assigned automatically unless an organization explicitly enables an employee-number policy.

## Relationships

| Concern | Owning surface | Directory role |
| --- | --- | --- |
| User / Account | 876 Account | Global human identity referenced across all services by opaque ID. |
| Organization, Membership, Org Roles, App Assignments | Core & Enterprise | System of record for digital membership and app access. |
| Departments, Positions, Locations, Work Profiles, Employee-Number Policies | Core & Enterprise | Directory metadata; read by Enterprise and product apps without synchronous calls to external HR services. |
| IAM Groups and Access Policies | Core & Enterprise | Group-based app access and rule-driven group membership automation. |
| Employment, Payroll, Compensation, Leave, Medical | External HR service (when active) | Strictly outside Enterprise; projects only approved directory fields when a work profile is HR-managed. |

## Examples

### Managing work profiles with or without HR

When a member's work profile is managed by Enterprise (the default), Enterprise administrators edit directory fields (department, position, job title, manager, location, employment type, employee number) directly. No HR service is required at runtime.

When an external HR integration takes authority for a profile, Enterprise displays the projected directory fields as read-only and rejects direct edits. Disabling the HR integration preserves the last projected values and returns management authority to Enterprise so administrators can resume editing without losing data.

### Automating app access from directory structure

Instead of granting permissions to a department directly, an organization creates an IAM group (for example, `Finance Ops`), assigns that group an app role in 876 Invoice, and attaches an Access Policy matching members in the Finance department. When a member moves departments, policy reconciliation updates their group membership automatically while explicit per-member denies remain enforced.

{% under-the-hood title="Under the hood" targetEntity="data-model:apps/api/EmployeeProfile" %}
Directory tables (`employee_profiles`, `org_departments`, `org_positions`, `employee_number_policies`), IAM group tables (`org_groups`, `org_group_members`, `org_group_app_assignments`), and policy tables (`org_access_policies`) live in Core `apps/api` and are managed through the Enterprise app.

{% source path="apps/api/prisma/schema/employee-profile.prisma" symbol="EmployeeProfile" role="owner" /%}
{% source path="apps/api/prisma/schema/org-group.prisma" symbol="OrgGroup" role="owner" /%}
{% source path="apps/api/prisma/schema/org-access-policy.prisma" symbol="OrgAccessPolicy" role="owner" /%}
{% source path="apps/api/src/modules/organizations/structure.service.ts" role="owner" /%}
{% source path="apps/api/src/modules/groups/groups.service.ts" role="owner" /%}
{% source path="apps/api/src/modules/access-policies/access-policies.evaluator.ts" role="enforcer" /%}
{% decision id="ADR-030" summary="Account, Enterprise, HR, Careers and Core identity ownership boundaries" status="accepted" /%}
{% /under-the-hood %}
