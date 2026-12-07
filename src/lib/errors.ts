import { UserError } from '../domain/actions'

/** Turns any thrown value into a message that is safe to show the user. */
export function friendlyError(error: unknown): string {
  if (error instanceof UserError) return error.message
  console.error(error)
  return 'Something went wrong. Please try again.'
}

/** Reads the message a server function sent with an error response, if there is one. */
export async function functionErrorMessage(error: unknown): Promise<string | null> {
  const response = (error as { context?: unknown } | null)?.context
  if (!(response instanceof Response)) return null
  try {
    const body = (await response.json()) as { error?: unknown }
    return typeof body.error === 'string' ? body.error : null
  } catch {
    return null
  }
}
