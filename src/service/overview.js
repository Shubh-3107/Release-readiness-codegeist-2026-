import { DAY_MS } from '../checks/util.js';

const MAX_COMPLETED = 20;

/**
 * Extra facts about a release that make the agent's answer more specific.
 * Pure function (no API calls).
 *
 * @param {object[]} issues  Normalised issues of the release.
 * @param {{releaseDate: string|null}} version
 * @param {number} [now]  Milliseconds since epoch (injectable for tests).
 * @returns {{daysUntilRelease: number|null, statusBreakdown: Object<string, number>, completed: object[]}}
 *   daysUntilRelease: whole days until the target date (negative = overdue, null = no date).
 *   statusBreakdown: how many issues sit in each status.
 *   completed: up to 20 finished issues (key, summary, type).
 */
export function buildOverview(issues, version, now = Date.now()) {
  const statusBreakdown = {};
  for (const issue of issues) {
    const status = issue.status || 'Unknown';
    statusBreakdown[status] = (statusBreakdown[status] || 0) + 1;
  }

  const releaseMs = version.releaseDate ? Date.parse(version.releaseDate) : NaN;
  const daysUntilRelease = Number.isNaN(releaseMs) ? null : Math.ceil((releaseMs - now) / DAY_MS);

  const completed = issues
    .filter((i) => i.isDone)
    .slice(0, MAX_COMPLETED)
    .map((i) => ({ key: i.key, summary: i.summary, type: i.type }));

  return { daysUntilRelease, statusBreakdown, completed };
}