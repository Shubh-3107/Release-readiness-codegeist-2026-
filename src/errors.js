import { ConfluenceError } from './confluence/pages.js';
import { JiraError } from './jira/client.js';

/** An error whose message is safe and useful to show to the user as-is. */
export class UserFacingError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UserFacingError';
  }
}

/**
 * Validate and normalise a Jira project key.
 *
 * @param {any} raw  Whatever the caller supplied.
 * @returns {string} Upper-case key, e.g. "SHIP".
 * @throws {UserFacingError} If it is not a plausible Jira project key.
 */
export function normalizeProjectKey(raw) {
  const key = String(raw ?? '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{1,9}$/.test(key)) {
    throw new UserFacingError(`"${raw ?? ''}" is not a valid Jira project key (example: SHIP).`);
  }
  return key;
}

/**
 * Validate a Confluence space key. Case is kept as typed (personal space keys
 * start with "~" and are case-sensitive); the lookup also tries upper case.
 *
 * @throws {UserFacingError} If it is not a plausible space key.
 */
export function normalizeSpaceKey(raw) {
  const key = String(raw ?? '').trim();
  if (!/^~?[A-Za-z0-9_-]{1,255}$/.test(key)) {
    throw new UserFacingError(`"${raw ?? ''}" is not a valid Confluence space key (example: ENG).`);
  }
  return key;
}

/**
 * Turn any thrown value into a message that is safe to show.
 * Full details should be logged separately with console.error.
 */
export function toFriendlyMessage(err) {
  if (err instanceof UserFacingError) return err.message;

  if (err instanceof ConfluenceError) {
    if (err.status === 404) return 'Confluence space not found, or you do not have permission to add pages there.';
    if (err.status === 401 || err.status === 403) {
      return 'Confluence refused the request. Make sure the app is installed in Confluence and you can add pages to that space.';
    }
    if (err.status === 400) return 'Confluence rejected the page. Please try again, and report it if it keeps happening.';
    if (err.status === 429) return 'Confluence is rate limiting the app. Please try again in a minute.';
    if (err.status >= 500) return 'Confluence is having problems right now. Please try again shortly.';
  }

  if (err instanceof JiraError) {
    if (err.status === 404) return 'Project not found, or the app has no access to it.';
    if (err.status === 401 || err.status === 403) {
      return "The app is not allowed to read this project. Check the app's Jira permissions and reinstall if the scopes changed.";
    }
    if (err.status === 429) return 'Jira is rate limiting the app. Please try again in a minute.';
    if (err.status >= 500) return 'Jira is having problems right now. Please try again shortly.';
  }

  return 'Something went wrong while checking release readiness. Please try again.';
}