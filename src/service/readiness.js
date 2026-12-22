import { LIMITS, RULES } from '../config.js';
import { runChecks } from '../checks/index.js';
import { scoreRelease } from '../checks/score.js';
import { normalizeProjectKey } from '../errors.js';
import { attachRemoteLinks, attachTransitions, loadRelease } from '../jira/queries.js';
import { getSnapshot, saveSnapshot, trackProject } from '../storage/snapshots.js';
import { buildOverview } from './overview.js';

/** Not-done issues first (they matter most), then done ones, up to the cap. */
function pickForHistory(issues) {
  return [...issues.filter((i) => !i.isDone), ...issues.filter((i) => i.isDone)].slice(0, LIMITS.DEEP_ANALYSIS_CAP);
}

/** Done issues that are expected to carry an evidence link, up to the cap. */
function pickForEvidence(issues) {
  return issues
    .filter(
      (i) =>
        i.isDone &&
        RULES.EVIDENCE_ISSUE_TYPES.includes(i.type) &&
        !RULES.NON_DELIVERY_RESOLUTIONS.includes((i.resolution || '').toLowerCase()),
    )
    .slice(0, LIMITS.EVIDENCE_LOOKUP_CAP);
}

/** Merge enriched copies back into the full issue list, matching by key. */
function mergeByKey(issues, enriched) {
  const byKey = new Map(enriched.map((e) => [e.key, e]));
  return issues.map((i) => (byKey.has(i.key) ? { ...i, ...byKey.get(i.key) } : i));
}

/**
 * Analyse one release and return BOTH the report and the enriched issues
 * (the release-notes feature needs the issues). Does NOT save anything.
 *
 * Pipeline: validate key -> load release + issues -> fetch status history and
 * web links for a bounded set of issues -> run checks -> score.
 *
 * @param {string} rawProjectKey  Project key as supplied by the caller.
 * @param {string} [versionName]  Fix version name; default = next unreleased.
 * @param {{now?: number}} [options]
 * @returns {Promise<{report: object, issues: object[]}>} `report.found` is false when no version matches.
 * @throws {UserFacingError|JiraError} For invalid input or unrecoverable Jira failures.
 */
export async function analyseRelease(rawProjectKey, versionName, { now = Date.now() } = {}) {
  const projectKey = normalizeProjectKey(rawProjectKey);

  const release = await loadRelease(projectKey, versionName);
  if (!release) {
    return {
      report: {
        found: false,
        projectKey,
        message: versionName
          ? `No version named "${versionName}" exists in project ${projectKey}.`
          : `Project ${projectKey} has no unreleased version to check.`,
      },
      issues: [],
    };
  }

  let issues = release.issues;

  // Extra Jira calls, bounded by config limits. Failures are recorded per
  // issue (transitionsError / linksError) instead of aborting the report.
  const historySet = pickForHistory(issues);
  const evidenceSet = pickForEvidence(issues);
  issues = mergeByKey(issues, await attachTransitions(historySet));
  issues = mergeByKey(issues, await attachRemoteLinks(evidenceSet));

  const checks = runChecks(issues, { now });

  const total = issues.length;
  const done = issues.filter((i) => i.isDone).length;
  const lookupFailures = issues.filter((i) => i.transitionsError || i.linksError).length;
  const stats = {
    total,
    done,
    notDone: total - done,
    percentDone: total === 0 ? 0 : Math.round((done / total) * 100),
    historyChecked: issues.filter((i) => Array.isArray(i.transitions)).length,
    linksChecked: issues.filter((i) => Array.isArray(i.remoteLinks)).length,
    lookupFailures,
  };

  const warnings = [];
  if (release.truncated) warnings.push(`Only the first ${LIMITS.MAX_RELEASE_ISSUES} issues of this release were analysed.`);
  if (total > LIMITS.DEEP_ANALYSIS_CAP) {
    warnings.push(`Status history was checked for ${stats.historyChecked} of ${total} issues (unfinished issues first).`);
  }
  if (lookupFailures > 0) warnings.push(`${lookupFailures} issue lookup(s) failed, so some checks may be incomplete.`);

  const { verdict, headline, reasons } = scoreRelease(checks, stats);

  const report = {
    found: true,
    projectKey,
    version: release.version,
    generatedAt: new Date(now).toISOString(),
    verdict,
    headline,
    stats,
    warnings,
    reasons,
    ...buildOverview(issues, release.version, now),
  };
  return { report, issues };
}

/**
 * Build a fresh readiness report for one release (report only). Does NOT save anything.
 * See analyseRelease for the pipeline and the errors it can throw.
 */
export async function buildReport(rawProjectKey, versionName, options) {
  return (await analyseRelease(rawProjectKey, versionName, options)).report;
}

/**
 * Save a report and remember its project for the scheduler. Storage problems
 * are logged but never thrown: a user should still get their answer.
 */
export async function persistReport(report) {
  if (!report.found) return;
  try {
    await saveSnapshot(report);
    await trackProject(report.projectKey);
  } catch (err) {
    console.error('persistReport failed', err);
  }
}

/**
 * For the UI: return the saved snapshot when there is one, otherwise (or when
 * `refresh` is true) build a new report and save it.
 */
export async function getReportForUi(rawProjectKey, refresh) {
  const projectKey = normalizeProjectKey(rawProjectKey);

  if (!refresh) {
    try {
      const cached = await getSnapshot(projectKey);
      if (cached) return cached;
    } catch (err) {
      console.error('getSnapshot failed, rebuilding', err);
    }
  }

  const report = await buildReport(projectKey);
  await persistReport(report);
  return report;
}