import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

/** Opens a collection row's menu and chooses one of its actions. */
export async function chooseRowAction(row: string, action: string) {
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: `Actions for ${row}` }))
  await user.click(await screen.findByRole('menuitem', { name: action }))
}
