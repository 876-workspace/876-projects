# Identity rules

Read only the row matching the change. Skip this index when none matches.
Paths below are relative to this index. A companion reference is not a preload list.

| Read when                                                                  | Rule                                                        |
| -------------------------------------------------------------------------- | ----------------------------------------------------------- |
| changing permissions, role resolution, route guards, or navigation gates   | [access-control.md](../access-control.md)                   |
| changing app roles, app membership, assignments, or module gates           | [app-access.md](../app-access.md)                           |
| changing organization provisioning or Workspace/Platform client operations | [workspace-control-plane.md](../workspace-control-plane.md) |
| creating, seeding, or evaluating a feature flag                            | [feature-flags.md](../feature-flags.md)                     |
| changing organization settings, module configuration, or preferences       | [module-settings.md](../module-settings.md)                 |
| changing provisioning manifests, seeds, or default catalogs                | [unversioned-defaults.md](../unversioned-defaults.md)       |
