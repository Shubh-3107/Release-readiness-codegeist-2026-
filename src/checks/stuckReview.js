import { RULES } from '../config.js';
import { DAY_MS, makeCheck, median, round1, toItem } from './util.js';

/**
 * Walk an issue's status history and measure its time in review-like statuses.
 * Every status change after entering review ends that stint, so the last
 * transition tells us whether the issue is still waiting.
 *
 * @param {{at: string, to: string}[]} transitions  Oldest first.
 * @returns {{completedMs: number[], openSinceMs: number|null}}
 *   completedMs: lengths of finished review stints.
 *   openSinceMs: when the current review stint began, or null if not in review.
 */
export function reviewStints(transitions) {
  const completedMs = [];
  let enteredAt = null;

  for (const t of transitions) {
    if (enteredAt !== null) {
      completedMs.push(Date.parse(t.at) - enteredAt);
      enteredAt = null;
    }
    if (RULES.REVIEW_STATUS_PATTERN.test(t.to || '')) enteredAt = Date.parse(t.at);
  }

  return { completedMs, openSinceMs: enteredAt };
}

/**
 * Flags unfinished issues waiting in review longer than is normal for this
 * team. "Normal" = 2x the median finished review time in this release; with
 * too little history a fixed default limit is used instead.
 *
 * @param {object[]} issues  Normalised issues, some with `transitions`.
 * @param {{now?: number}} [ctx]  `now` in ms (injectable for tests).
 * @returns {object} A check result with a baseline note.
 */
export function checkStuckReview(issues, { now = Date.now() } = {}) {
  const analysed = issues.filter((i) => Array.isArray(i.transitions));

  const finishedDays = analysed
    .flatMap((i) => reviewStints(i.transitions).completedMs)
    .map((ms) => ms / DAY_MS);

  const baseline = finishedDays.length >= RULES.MIN_BASELINE_SAMPLES ? median(finishedDays) : null;
  const limitDays =
    baseline !== null ? Math.max(baseline * RULES.STUCK_MULTIPLIER, RULES.MIN_STUCK_DAYS) : RULES.DEFAULT_STUCK_DAYS;

  const items = [];
  for (const issue of analysed) {
    if (issue.isDone) continue;
    const { openSinceMs } = reviewStints(issue.transitions);
    if (openSinceMs === null) continue;

    const waitingDays = (now - openSinceMs) / DAY_MS;
    if (waitingDays >= limitDays) {
      const context = baseline !== null ? ` (this team's median review takes ${round1(baseline)} days)` : '';
      items.push(toItem(issue, 'amber', `waiting in "${issue.status}" for ${round1(waitingDays)} days${context}`));
    }
  }

  const note =
    baseline !== null
      ? `Flagging reviews waiting longer than ${round1(limitDays)} days (2x this release's median of ${round1(baseline)} days).`
      : `Not enough finished reviews for a baseline, so flagging reviews waiting longer than ${limitDays} days.`;

  return makeCheck('stuck-review', 'Work stuck in review', items, note);
}
