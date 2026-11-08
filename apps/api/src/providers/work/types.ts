import type { ProjectsError } from '../../http/errors.js'
import type { WorkProvider as SdkWorkProvider } from '@876/projects/providers'
export type * from '@876/projects/host-contracts/work'

export type WorkProvider = SdkWorkProvider<ProjectsError>
