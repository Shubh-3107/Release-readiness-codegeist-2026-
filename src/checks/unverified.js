import { RULES } from '../config.js';
import { makeCheck, toItem } from './util.js';

/**
 * Flags issues marked done that have no web link at all (PR, build, test
 * report...). An issue is only judged when its links were actually fetched
 * (`remoteLinks` is an array); otherwise we cannot claim anything about it.
 *
 * @param {object[]} issues  Normalised issues, some with `remoteLinks`.
 * @returns {object} A check result with a coverage note.
 */
export function checkUnverified(issues) {
  const expectsEvidence = (issue) =>
    issue.isDone &&
    RULES.EVIDENCE_ISSUE_TYPES.includes(issue.type) &&
    !RULES.NON_DELIVERY_RESOLUTIONS.includes((issue.resolution || '').toLowerCase());

  const shouldHaveEvidence = issues.filter(expectsEvidence);
  const checked = shouldHaveEvidence.filter((i) => Array.isArray(i.remoteLinks));

  const items = checked
    .filter((i) => i.remoteLinks.length === 0)
    .map((i) => toItem(i, 'amber', 'marked done but has no web link (pull request, build or test report)'));

  const note =
    shouldHaveEvidence.length === 0
      ? null
      : `Checked ${checked.length} of ${shouldHaveEvidence.length} done issues for a linked pull request, build or test report.`;

  return makeCheck('unverified', 'Done without evidence', items, note);
}
