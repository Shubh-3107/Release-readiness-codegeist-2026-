import { createPage, getSpaceId } from '../confluence/pages.js';
import { releaseNotesTitle, renderReleaseNotes } from '../confluence/releaseNotes.js';
import { normalizeProjectKey, normalizeSpaceKey, UserFacingError } from '../errors.js';
import { analyseRelease } from './readiness.js';

/**
 * Draft release notes for a Jira release and publish them as a Confluence page.
 *
 * Pipeline: validate keys -> find the space (cheap, so a typo fails fast) ->
 * analyse the release -> render the page -> create it.
 *
 * @param {string} rawProjectKey  Jira project key.
 * @param {string} [versionName]  Fix version; default = next unreleased.
 * @param {string} rawSpaceKey  Confluence space key to publish into.
 * @returns {Promise<object>}
 *   { created: true, found: true, version, verdict, title, url, counts }, or
 *   { created: false, found: false, message } when no version matches.
 * @throws {UserFacingError|JiraError|ConfluenceError}
 */
export async function createReleaseNotes(rawProjectKey, versionName, rawSpaceKey) {
  const projectKey = normalizeProjectKey(rawProjectKey);
  const spaceKey = normalizeSpaceKey(rawSpaceKey);

  const spaceId = await getSpaceId(spaceKey);
  if (!spaceId) {
    throw new UserFacingError(`Confluence space "${spaceKey}" was not found, or you do not have access to it.`);
  }

  const { report, issues } = await analyseRelease(projectKey, versionName);
  if (!report.found) return { created: false, found: false, message: report.message };

  const { html, counts } = renderReleaseNotes(report, issues);
  if (counts.features + counts.bugs === 0) {
    throw new UserFacingError(
      `Nothing to publish yet: release ${report.version.name} has no finished issues. (${counts.open} still open.)`,
    );
  }

  const page = await createPage({ spaceId, title: releaseNotesTitle(report), html });

  return {
    created: true,
    found: true,
    version: report.version.name,
    verdict: report.verdict,
    title: page.title,
    url: page.url,
    counts,
  };
}