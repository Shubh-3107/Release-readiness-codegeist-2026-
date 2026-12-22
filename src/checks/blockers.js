import { RULES } from '../config.js';
import { makeCheck, toItem } from './util.js';

/**
 * Flags unfinished issues that are (a) blocked by unfinished work,
 * (b) holding up other unfinished work, or (c) release-critical by priority.
 *
 * @param {object[]} issues  Normalised issues (see jira/queries.normalizeIssue).
 * @returns {object} A check result (see util.makeCheck). Needs no extra API data.
 */
export function checkBlockers(issues) {
  const items = [];

  for (const issue of issues) {
    if (issue.isDone) continue;

    const details = [];
    const openBlockers = issue.blockedBy.filter((b) => !b.isDone);
    if (openBlockers.length > 0) {
      details.push(`blocked by ${openBlockers.map((b) => `${b.key} (${b.status})`).join(', ')}`);
    }
    const holdingUp = (issue.blocks || []).filter((b) => !b.isDone);
    if (holdingUp.length > 0) {
      details.push(`is holding up ${holdingUp.map((b) => b.key).join(', ')}`);
    }
    if (RULES.CRITICAL_PRIORITIES.includes(issue.priority)) {
      details.push(`${issue.priority} priority and still "${issue.status}"`);
    }

    if (details.length > 0) items.push(toItem(issue, 'red', details.join('; ')));
  }

  return makeCheck('blockers', 'Blockers and critical open issues', items);
}