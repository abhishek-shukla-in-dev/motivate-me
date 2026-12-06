import { UserError } from '../domain/actions'

/** Turns any thrown value into a message that is safe to show the user. */
export function friendlyError(error: unknown): string {
  if (error instanceof UserError) return error.message
  console.error(error)
  return 'Something went wrong. Please try again.'
}
