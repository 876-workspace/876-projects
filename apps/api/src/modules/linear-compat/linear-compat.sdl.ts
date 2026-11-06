/**
 * Linear-named GraphQL schema subset (v1). Fields and arguments that Linear
 * has but this subset omits are rejected at validation time with
 * extensions.code UNSUPPORTED; some declared-but-unsupported inputs are kept
 * here only so the resolver can reject them with a path.
 */
export const LINEAR_COMPAT_SDL = /* GraphQL */ `
  scalar DateTime

  enum PaginationOrderBy {
    createdAt
    updatedAt
  }

  type PageInfo {
    hasNextPage: Boolean!
    hasPreviousPage: Boolean!
    startCursor: String
    endCursor: String
  }

  type User {
    id: ID!
    name: String
    email: String
  }

  type Team {
    id: ID!
    key: String!
    name: String!
    description: String
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type TeamEdge {
    cursor: String!
    node: Team!
  }

  type TeamConnection {
    nodes: [Team!]!
    edges: [TeamEdge!]!
    pageInfo: PageInfo!
  }

  type UserEdge {
    cursor: String!
    node: User!
  }

  type UserConnection {
    nodes: [User!]!
    edges: [UserEdge!]!
    pageInfo: PageInfo!
  }

  type Project {
    id: ID!
    name: String!
    description: String
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type ProjectEdge {
    cursor: String!
    node: Project!
  }

  type ProjectConnection {
    nodes: [Project!]!
    edges: [ProjectEdge!]!
    pageInfo: PageInfo!
  }

  type Cycle {
    id: ID!
    number: Float!
    name: String
    startsAt: DateTime!
    endsAt: DateTime!
    completedAt: DateTime
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type CycleEdge {
    cursor: String!
    node: Cycle!
  }

  type CycleConnection {
    nodes: [Cycle!]!
    edges: [CycleEdge!]!
    pageInfo: PageInfo!
  }

  type WorkflowState {
    id: ID!
    name: String!
    type: String!
    color: String!
    position: Float!
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type WorkflowStateEdge {
    cursor: String!
    node: WorkflowState!
  }

  type WorkflowStateConnection {
    nodes: [WorkflowState!]!
    edges: [WorkflowStateEdge!]!
    pageInfo: PageInfo!
  }

  type IssueLabel {
    id: ID!
    name: String!
    color: String!
    description: String
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type IssueLabelEdge {
    cursor: String!
    node: IssueLabel!
  }

  type IssueLabelConnection {
    nodes: [IssueLabel!]!
    edges: [IssueLabelEdge!]!
    pageInfo: PageInfo!
  }

  type Issue {
    id: ID!
    identifier: String!
    number: Float!
    title: String!
    description: String
    priority: Int!
    createdAt: DateTime!
    updatedAt: DateTime!
    state: WorkflowState
    team: Team
    assignee: User
    project: Project
    cycle: Cycle
    labels(
      first: Int
      after: String
      last: Int
      before: String
    ): IssueLabelConnection!
  }

  type IssueEdge {
    cursor: String!
    node: Issue!
  }

  type IssueConnection {
    nodes: [Issue!]!
    edges: [IssueEdge!]!
    pageInfo: PageInfo!
  }

  type Comment {
    id: ID!
    body: String!
    createdAt: DateTime!
    updatedAt: DateTime!
    user: User
    issue: Issue
  }

  type CommentEdge {
    cursor: String!
    node: Comment!
  }

  type CommentConnection {
    nodes: [Comment!]!
    edges: [CommentEdge!]!
    pageInfo: PageInfo!
  }

  input IDComparator {
    eq: ID
    neq: ID
    in: [ID!]
    nin: [ID!]
  }

  input NullableIDComparator {
    eq: ID
    neq: ID
    in: [ID!]
    nin: [ID!]
    null: Boolean
  }

  input NumberComparator {
    eq: Float
    neq: Float
    in: [Float!]
    nin: [Float!]
    lte: Float
    lt: Float
    gt: Float
    gte: Float
  }

  input TeamFilter {
    id: IDComparator
  }

  input WorkflowStateFilter {
    id: IDComparator
  }

  input NullableUserFilter {
    id: IDComparator
    null: Boolean
  }

  input NullableProjectFilter {
    id: IDComparator
    null: Boolean
  }

  input NullableCycleFilter {
    id: IDComparator
    null: Boolean
  }

  input IssueLabelFilter {
    id: IDComparator
  }

  input IssueLabelCollectionFilter {
    id: IDComparator
    some: IssueLabelFilter
    every: IssueLabelFilter
    null: Boolean
  }

  input NullableNumberComparator {
    eq: Float
    neq: Float
    in: [Float!]
    nin: [Float!]
    lte: Float
    lt: Float
    gt: Float
    gte: Float
    null: Boolean
  }

  input IssueFilter {
    id: IDComparator
    team: TeamFilter
    state: WorkflowStateFilter
    assignee: NullableUserFilter
    project: NullableProjectFilter
    cycle: NullableCycleFilter
    priority: NullableNumberComparator
    labels: IssueLabelCollectionFilter
    and: [IssueFilter!]
    or: [IssueFilter!]
  }

  input CommentIssueFilter {
    id: IDComparator
  }

  input CommentFilter {
    issue: CommentIssueFilter
  }

  input IssueCreateInput {
    teamId: String!
    title: String!
    description: String
    priority: Int
    stateId: String
    assigneeId: String
    projectId: String
    cycleId: String
    labelIds: [String!]
    parentId: String
    estimate: Int
    dueDate: String
    subscriberIds: [String!]
    templateId: String
    createAsUser: String
    sortOrder: Float
  }

  input IssueUpdateInput {
    title: String
    description: String
    priority: Int
    stateId: String
    assigneeId: String
    projectId: String
    cycleId: String
    labelIds: [String!]
    teamId: String
    parentId: String
    estimate: Int
    dueDate: String
    subscriberIds: [String!]
    sortOrder: Float
  }

  input CommentCreateInput {
    issueId: String!
    body: String!
    parentId: String
    createAsUser: String
  }

  type IssuePayload {
    success: Boolean!
    issue: Issue
  }

  type CommentPayload {
    success: Boolean!
    comment: Comment
  }

  type Query {
    viewer: User!
    teams(
      first: Int
      after: String
      last: Int
      before: String
      orderBy: PaginationOrderBy
    ): TeamConnection!
    team(id: String!): Team!
    users(
      first: Int
      after: String
      last: Int
      before: String
      orderBy: PaginationOrderBy
    ): UserConnection!
    user(id: String!): User!
    issues(
      first: Int
      after: String
      last: Int
      before: String
      orderBy: PaginationOrderBy
      filter: IssueFilter
    ): IssueConnection!
    issue(id: String!): Issue!
    projects(
      first: Int
      after: String
      last: Int
      before: String
      orderBy: PaginationOrderBy
    ): ProjectConnection!
    project(id: String!): Project!
    cycles(
      first: Int
      after: String
      last: Int
      before: String
      orderBy: PaginationOrderBy
    ): CycleConnection!
    workflowStates(
      first: Int
      after: String
      last: Int
      before: String
      orderBy: PaginationOrderBy
    ): WorkflowStateConnection!
    issueLabels(
      first: Int
      after: String
      last: Int
      before: String
      orderBy: PaginationOrderBy
    ): IssueLabelConnection!
    comments(
      first: Int
      after: String
      last: Int
      before: String
      orderBy: PaginationOrderBy
      filter: CommentFilter
    ): CommentConnection!
  }

  type Mutation {
    issueCreate(input: IssueCreateInput!): IssuePayload!
    issueUpdate(id: String!, input: IssueUpdateInput!): IssuePayload!
    commentCreate(input: CommentCreateInput!): CommentPayload!
  }
`
