import { RULES } from '../config.js';
import { makeCheck, toItem } from './util.js';

/**
 * Flags issues that were moved out of a done status after being finished.
 * Once is amber; two or more times is red.
 *
 * "Done status" = the default names in config plus the status names of the
 * release's issues that are done right now (so custom workflows work).
 * Only issues whose status history was fetched (`transitions` is an array)
 * are judged.
 *
 * @param {object[]} issues  Normalised issues, some with `transitions`.
 * @returns {object} A check result with a coverage note.
 */
export function checkReopens(issues) {
  const doneNames = new Set(RULES.DONE_STATUS_NAMES);
  for (const issue of issues) {
    if (issue.isDone && issue.status) doneNames.add(issue.status.toLowerCase());
  }

  const analysed = issues.filter((i) => Array.isArray(i.transitions));
  const items = [];

  for (const issue of analysed) {
    const reopens = issue.transitions.filter(
      (t) => doneNames.has((t.from || '').toLowerCase()) && !doneNames.has((t.to || '').toLowerCase()),
    );
    if (reopens.length === 0) continue;

    const lastDate = String(reopens[reopens.length - 1].at).slice(0, 10);
    items.push(
      toItem(issue, reopens.length >= 2 ? 'red' : 'amber', `reopened ${reopens.length} time(s), most recently on ${lastDate}`),
    );
  }

  const note = `Status history checked for ${analysed.length} of ${issues.length} issues.`;
  return makeCheck('reopens', 'Reopened after being done', items, note);
}
