import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'

type Entry = { value: string; count: number }
export type LinearUnmatched = {
  teams: Entry[]
  states: Entry[]
  people: Entry[]
}

const SECTIONS = [
  { key: 'teams', title: 'Unmatched Teams', label: 'Linear Team' },
  { key: 'states', title: 'Unmatched workflow states', label: 'Linear state' },
  { key: 'people', title: 'Unmatched people', label: 'Linear person (email)' },
] as const

/** What the preview could not match, with the number of rows each gap affects. */
export function LinearUnmatchedSections({
  unmatched,
}: {
  unmatched: LinearUnmatched | null
}) {
  if (!unmatched) return null
  return (
    <>
      {SECTIONS.map((section) => {
        const entries = unmatched[section.key]
        return (
          <Card key={section.key}>
            <CardHeader>
              <CardTitle>{section.title}</CardTitle>
            </CardHeader>
            <CardContent className="px-0">
              <Table>
                <TableCaption className="sr-only">{section.title}</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>{section.label}</TableHead>
                    <TableHead>Rows</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {entries.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={2}
                        className="text-fg-muted py-12 text-center"
                      >
                        Everything matched
                      </TableCell>
                    </TableRow>
                  ) : (
                    entries.map((entry) => (
                      <TableRow key={entry.value}>
                        <TableCell className="text-fg text-small">
                          {entry.value}
                        </TableCell>
                        <TableCell className="text-fg text-small text-right tabular-nums">
                          {entry.count}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
            <CardFooter className="text-fg-muted text-caption border-t">
              {`${entries.length} in this view`}
            </CardFooter>
          </Card>
        )
      })}
    </>
  )
}
