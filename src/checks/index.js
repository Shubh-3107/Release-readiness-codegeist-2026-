import { checkBlockers } from './blockers.js';
import { checkReopens } from './reopens.js';
import { checkStuckReview } from './stuckReview.js';
import { checkUnfinished } from './unfinished.js';
import { checkUnverified } from './unverified.js';

/**
 * Run every readiness check. To add a new check, write a function that takes
 * issues and returns util.makeCheck(...), then add it to this list.
 *
 * @param {object[]} issues  Normalised issues, enriched where possible.
 * @param {{now?: number}} [ctx]
 * @returns {object[]} One check result per check.
 */
export function runChecks(issues, ctx = {}) {
  return [
    checkBlockers(issues),
    checkUnfinished(issues),
    checkUnverified(issues),
    checkReopens(issues),
    checkStuckReview(issues, ctx),
  ];
}