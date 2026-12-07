import { friendlyError } from '../../lib/errors'

/**
 * Runs one owner action, shows the outcome, and reloads the list either way.
 * A reload on failure matters: someone else may have changed the item first.
 * An action can return its own success message, e.g. one that reports a count.
 * Resolves true when the action worked, so forms know when to close.
 */
export async function runOwnerAction(
  action: () => Promise<string | void>,
  options: { success: string; notify: (message: string) => void; reload: () => void },
): Promise<boolean> {
  try {
    const message = await action()
    options.notify(typeof message === 'string' ? message : options.success)
    return true
  } catch (error) {
    options.notify(friendlyError(error))
    return false
  } finally {
    options.reload()
  }
}
