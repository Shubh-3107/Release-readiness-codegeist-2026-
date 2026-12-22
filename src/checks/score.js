import { LIMITS } from '../config.js';
import { SEVERITY_RANK } from './util.js';

/**
 * Turn check results into a verdict and a ranked list of reasons.
 *
 * Rules (the only place the verdict is decided):
 *   any red item   -> NO-GO
 *   else any amber -> CAUTION
 *   else           -> GO
 *   no issues      -> NO-DATA
 *
 * @param {object[]} checks  Results from checks/index.runChecks.
 * @param {{total: number, percentDone: number}} stats
 * @returns {{verdict: string, headline: string, reasons: object[]}}
 */
export function scoreRelease(checks, stats) {
  if (stats.total === 0) {
    return { verdict: 'NO-DATA', headline: 'No issues are assigned to this release.', reasons: [] };
  }

  const flagged = checks.filter((c) => c.items.length > 0);
  const allItems = flagged.flatMap((c) => c.items);
  const redCount = allItems.filter((i) => i.severity === 'red').length;
  const amberCount = allItems.filter((i) => i.severity === 'amber').length;

  let verdict = 'GO';
  if (redCount > 0) verdict = 'NO-GO';
  else if (amberCount > 0) verdict = 'CAUTION';

  const headline =
    verdict === 'GO'
      ? `All ${stats.total} issues look release-ready (${stats.percentDone}% done).`
      : `${verdict}: ${redCount} serious and ${amberCount} minor signal(s) across ${stats.total} issues (${stats.percentDone}% done).`;

  const reasons = flagged
    .map((c) => ({
      id: c.id,
      title: c.title,
      severity: c.severity,
      count: c.items.length,
      note: c.note,
      items: [...c.items]
        .sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity])
        .slice(0, LIMITS.MAX_ITEMS_PER_REASON),
    }))
    .sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || b.count - a.count);

  return { verdict, headline, reasons };
}
