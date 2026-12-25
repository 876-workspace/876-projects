import {
  ProjectListLayout,
  type ProjectListLayoutProps,
} from '../../_components/project-list-layout'

export default function ProjectRunsLayout(props: ProjectListLayoutProps) {
  return (
    <ProjectListLayout resource="projects.runs" section="runs" {...props} />
  )
}
