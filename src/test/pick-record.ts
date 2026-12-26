import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

/** Chooses a record in an `EntitySelect`, as a person would. */
export async function pickRecord(
  label: string | RegExp,
  option: string | RegExp
) {
  const user = userEvent.setup()
  await user.click(await screen.findByRole('combobox', { name: label }))
  await user.click(await screen.findByRole('option', { name: option }))
}
