import { kvs } from '@forge/kvs';
import { LIMITS } from '../config.js';

// Keys use only letters, digits, "_" and "-" to stay safely inside KVS rules.
const snapshotKey = (projectKey) => `snapshot_${projectKey}`;
const historyKey = (projectKey) => `history_${projectKey}`;
const TRACKED_KEY = 'tracked-projects';

/**
 * @returns {Promise<object|null>} The latest saved report for a project, or null.
 * Storage: kvs.get
 */
export async function getSnapshot(projectKey) {
  return (await kvs.get(snapshotKey(projectKey))) || null;
}

/**
 * @returns {Promise<object[]>} Recent verdicts, oldest first. Never throws:
 * history is a nice-to-have, so a failure returns an empty list.
 */
export async function getHistory(projectKey) {
  try {
    return (await kvs.get(historyKey(projectKey))) || [];
  } catch (err) {
    console.error('getHistory failed', err);
    return [];
  }
}

/**
 * Save the report as the latest snapshot and append a short entry to the
 * project's history (trimmed to the most recent entries).
 * Storage: kvs.get, kvs.set (x2)
 */
export async function saveSnapshot(report) {
  await kvs.set(snapshotKey(report.projectKey), report);

  const history = await getHistory(report.projectKey);
  history.push({
    at: report.generatedAt,
    version: report.version.name,
    verdict: report.verdict,
    notDone: report.stats.notDone,
    total: report.stats.total,
  });
  await kvs.set(historyKey(report.projectKey), history.slice(-LIMITS.HISTORY_LENGTH));
}

/** @returns {Promise<string[]>} Project keys the scheduler refreshes. */
export async function listTrackedProjects() {
  return (await kvs.get(TRACKED_KEY)) || [];
}

/**
 * Remember a project so the scheduler keeps its snapshot fresh.
 * Capped at LIMITS.MAX_TRACKED_PROJECTS to bound scheduled work.
 */
export async function trackProject(projectKey) {
  const list = await listTrackedProjects();
  if (list.includes(projectKey) || list.length >= LIMITS.MAX_TRACKED_PROJECTS) return;
  await kvs.set(TRACKED_KEY, [...list, projectKey]);
}
