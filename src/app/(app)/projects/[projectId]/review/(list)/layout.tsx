import {
  ProjectListLayout,
  type ProjectListLayoutProps,
} from '../../_components/project-list-layout'

export default function ProjectReviewLayout(props: ProjectListLayoutProps) {
  return (
    <ProjectListLayout
      resource="projects.reviews"
      section="review"
      {...props}
    />
  )
}
