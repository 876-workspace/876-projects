import type {
  HostedPageProps,
  HostedProjectsClient,
} from '@/app-host/extension-types'

export type HostedWebContext = Pick<
  HostedPageProps,
  'organizationId' | 'userId' | 'actorMembershipId' | 'client'
>

export type HostedWebClient = Pick<
  HostedProjectsClient,
  'deliveryLibrary' | 'customers' | 'engagements' | 'extensions'
>
