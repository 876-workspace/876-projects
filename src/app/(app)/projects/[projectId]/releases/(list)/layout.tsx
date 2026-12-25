import {
  ProjectListLayout,
  type ProjectListLayoutProps,
} from '../../_components/project-list-layout'

export default function ProjectReleasesLayout(props: ProjectListLayoutProps) {
  return (
    <ProjectListLayout
      resource="projects.releases"
      section="releases"
      {...props}
    />
  )
}
