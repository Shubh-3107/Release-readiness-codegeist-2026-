import Resolver from '@forge/resolver';
import { toFriendlyMessage } from './errors.js';
import { buildReport, getReportForUi, persistReport } from './service/readiness.js';
import { createReleaseNotes } from './service/releaseNotes.js';
import { getHistory, listTrackedProjects } from './storage/snapshots.js';

/**
 * Rovo action handler (manifest: check-release-readiness -> checkReadiness).
 *
 * @param {object} payload  Action inputs are top-level fields (projectKey,
 *   versionName). The project the user is looking at, if any, is at
 *   payload.context.jira.projectKey.
 * @returns {Promise<object>} A report, or { error: true, message } so the
 *   agent can explain a failure instead of crashing.
 */
export async function checkReadiness(payload) {
  try {
    const projectKey = payload?.projectKey || payload?.context?.jira?.projectKey;
    if (!projectKey) {
      return { error: true, message: 'No project key was provided. Ask the user which Jira project to check.' };
    }

    const report = await buildReport(projectKey, payload?.versionName || undefined);
    await persistReport(report);
    return report;
  } catch (err) {
    console.error('checkReadiness failed', err);
    return { error: true, message: toFriendlyMessage(err) };
  }
}

/**
 * Rovo action handler (manifest: create-release-notes -> createNotes).
 * Creates a Confluence page with release notes drafted from the finished
 * issues of a release.
 *
 * @param {object} payload  projectKey (or payload.context.jira.projectKey),
 *   versionName (optional) and spaceKey (required).
 * @returns {Promise<object>} { created: true, title, url, counts, ... } or
 *   { error: true, message } so the agent can explain a failure.
 */
export async function createNotes(payload) {
  try {
    const projectKey = payload?.projectKey || payload?.context?.jira?.projectKey;
    if (!projectKey) {
      return { error: true, message: 'No project key was provided. Ask the user which Jira project to use.' };
    }
    if (!payload?.spaceKey) {
      return { error: true, message: 'No Confluence space key was provided. Ask the user which space the notes should go in.' };
    }

    return await createReleaseNotes(projectKey, payload?.versionName || undefined, payload.spaceKey);
  } catch (err) {
    console.error('createNotes failed', err);
    return { error: true, message: toFriendlyMessage(err) };
  }
}

/**
 * Scheduled trigger (manifest: daily-refresh -> refresh). Rebuilds the
 * snapshot of every tracked project, one at a time. One project failing does
 * not stop the others. Forge does not retry failed scheduled runs.
 */
export async function refreshSnapshots() {
  const projects = await listTrackedProjects();
  console.log(`refreshSnapshots: ${projects.length} project(s)`);

  for (const projectKey of projects) {
    try {
      const report = await buildReport(projectKey);
      await persistReport(report);
      console.log(`refreshSnapshots: ${projectKey} -> ${report.found ? report.verdict : 'no version'}`);
    } catch (err) {
      console.error(`refreshSnapshots failed for ${projectKey}`, err);
    }
  }
}

/**
 * Resolver for the project page UI. The frontend calls
 * invoke('getReport', { projectKey, refresh }).
 * Returns { ok: true, report, history } or { ok: false, message }.
 */
const resolver = new Resolver();

resolver.define('getReport', async ({ payload }) => {
  try {
    const report = await getReportForUi(payload?.projectKey, Boolean(payload?.refresh));
    const history = report.found ? await getHistory(report.projectKey) : [];
    return { ok: true, report, history };
  } catch (err) {
    console.error('getReport failed', err);
    return { ok: false, message: toFriendlyMessage(err) };
  }
});

export const handler = resolver.getDefinitions();