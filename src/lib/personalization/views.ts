export {
  EMPTY_VIEW_PREFERENCE,
  resourceKeySchema,
  viewRefSchema,
  viewPreferenceSchema,
  type ViewPreference,
} from '@876/projects/preferences'

import {
  EMPTY_VIEW_PREFERENCE,
  type ViewPreference,
} from '@876/projects/preferences'

export function getNamedViewPreference(
  views: Readonly<Record<string, ViewPreference>> | undefined,
  resource: string
): ViewPreference {
  return views && Object.hasOwn(views, resource)
    ? views[resource]!
    : EMPTY_VIEW_PREFERENCE
}
