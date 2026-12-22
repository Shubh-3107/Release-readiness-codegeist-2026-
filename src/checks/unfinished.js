import { makeCheck, toItem } from './util.js';

/**
 * Flags every issue in the release that is not done.
 * Not started (status category "new") is red; anything in progress is amber.
 *
 * @param {object[]} issues  Normalised issues.
 * @returns {object} A check result. Needs no extra API data.
 */
export function checkUnfinished(issues) {
  const items = [];

  for (const issue of issues) {
    if (issue.isDone) continue;

    if (issue.statusCategory === 'new') {
      items.push(toItem(issue, 'red', `not started ("${issue.status}")`));
    } else {
      items.push(toItem(issue, 'amber', `not done yet ("${issue.status}")`));
    }
  }

  return makeCheck('unfinished', 'Unfinished work', items);
}
