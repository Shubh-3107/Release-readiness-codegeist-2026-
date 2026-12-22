import { route } from '@forge/api';
import { LIMITS, RULES } from '../config.js';
import { jiraGet, mapLimit, searchIssues } from './client.js';

const ISSUE_FIELDS = [
  'summary',
  'status',
  'issuetype',
  'priority',
  'assignee',
  'issuelinks',
  'resolution',
  'resolutiondate',
  'created',
  'updated',
];

/** Escape a value for use inside a double-quoted JQL string. */
const jqlEscape = (value) => String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');

// ---------------------------------------------------------------
// Versions (releases)
// ---------------------------------------------------------------

/**
 * @param {string} projectKey  Already validated (see errors.normalizeProjectKey).
 * @returns {Promise<object[]>} All versions of the project.
 * API: GET /rest/api/3/project/{key}/versions
 */
export async function getVersions(projectKey) {
  return jiraGet(route`/rest/api/3/project/${projectKey}/versions`);
}

/**
 * Pick the release to analyse.
 * - versionName given: exact match, case-insensitive.
 * - otherwise: the unreleased, non-archived version with the earliest
 *   release date (versions without a date sort last).
 *
 * @returns {Promise<object|null>} A Jira version, or null if nothing matches.
 */
export async function getTargetVersion(projectKey, versionName) {
  const versions = await getVersions(projectKey);

  if (versionName) {
    const wanted = String(versionName).trim().toLowerCase();
    return versions.find((v) => v.name.toLowerCase() === wanted) || null;
  }

  const open = versions
    .filter((v) => !v.released && !v.archived)
    .sort((a, b) => {
      const da = a.releaseDate ? Date.parse(a.releaseDate) : Infinity;
      const db = b.releaseDate ? Date.parse(b.releaseDate) : Infinity;
      if (da === db) return 0;
      return da < db ? -1 : 1;
    });

  return open[0] || null;
}

// ---------------------------------------------------------------
// Issues in a release
// ---------------------------------------------------------------

/**
 * Convert a raw Jira issue into the small shape the checks use.
 * Pure function (no API calls).
 *
 * "A blocks B": on A the link has an outwardIssue (B); on B it has an
 * inwardIssue (A). So `blockedBy` is built from inwardIssue entries.
 */
export function normalizeIssue(raw) {
  const f = raw.fields || {};
  const links = f.issuelinks || [];

  const toRef = (issue) => ({
    key: issue.key,
    summary: issue.fields?.summary,
    status: issue.fields?.status?.name,
    isDone: issue.fields?.status?.statusCategory?.key === 'done',
  });

  const isBlockingLink = (l) => RULES.BLOCKING_LINK_TYPES.includes(l.type?.name);

  return {
    key: raw.key,
    summary: f.summary,
    type: f.issuetype?.name,
    priority: f.priority?.name || null,
    status: f.status?.name,
    statusCategory: f.status?.statusCategory?.key, // 'new' | 'indeterminate' | 'done'
    isDone: f.status?.statusCategory?.key === 'done',
    assignee: f.assignee?.displayName || null,
    resolution: f.resolution?.name || null,
    resolvedAt: f.resolutiondate || null,
    created: f.created,
    updated: f.updated,
    blockedBy: links.filter((l) => isBlockingLink(l) && l.inwardIssue).map((l) => toRef(l.inwardIssue)),
    blocks: links.filter((l) => isBlockingLink(l) && l.outwardIssue).map((l) => toRef(l.outwardIssue)),
  };
}

/**
 * All issues whose Fix Version is the given release.
 *
 * @returns {Promise<{issues: object[], truncated: boolean}>}
 *   `truncated` is true when the release has more than `maxIssues` issues.
 * API: GET /rest/api/3/search/jql
 */
export async function getReleaseIssues(projectKey, versionName, { maxIssues = LIMITS.MAX_RELEASE_ISSUES } = {}) {
  const jql =
    `project = "${jqlEscape(projectKey)}" AND fixVersion = "${jqlEscape(versionName)}" ` +
    'ORDER BY priority DESC, updated DESC';

  // Ask for one extra so we can tell whether there was more.
  const raw = await searchIssues(jql, ISSUE_FIELDS, { maxIssues: maxIssues + 1 });
  return {
    issues: raw.slice(0, maxIssues).map(normalizeIssue),
    truncated: raw.length > maxIssues,
  };
}

/**
 * Load a release and its issues.
 *
 * @returns {Promise<{version: object, issues: object[], truncated: boolean}|null>}
 *   null when the project has no matching version.
 */
export async function loadRelease(projectKey, versionName) {
  const version = await getTargetVersion(projectKey, versionName);
  if (!version) return null;

  const { issues, truncated } = await getReleaseIssues(projectKey, version.name);
  return {
    version: {
      id: version.id,
      name: version.name,
      releaseDate: version.releaseDate || null,
      overdue: Boolean(version.overdue),
    },
    issues,
    truncated,
  };
}

// ---------------------------------------------------------------
// Per-issue history and links (extra API calls: use sparingly)
// ---------------------------------------------------------------

/**
 * Status changes of one issue, oldest first.
 *
 * @returns {Promise<{at: string, from: string, to: string, author: string|null}[]>}
 * API: GET /rest/api/3/issue/{key}/changelog (paginated with startAt)
 */
export async function getTransitions(issueKey) {
  const transitions = [];
  let startAt = 0;

  for (;;) {
    const page = await jiraGet(route`/rest/api/3/issue/${issueKey}/changelog?startAt=${startAt}&maxResults=100`);
    const values = page.values || [];

    for (const entry of values) {
      for (const item of entry.items || []) {
        if (item.field === 'status') {
          transitions.push({
            at: entry.created,
            from: item.fromString,
            to: item.toString,
            author: entry.author?.displayName || null,
          });
        }
      }
    }

    if (page.isLast || values.length === 0) break;
    startAt += values.length;
  }

  return transitions.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/**
 * Web links attached to one issue (where PR / build / test links live).
 *
 * @returns {Promise<{title: string, url: string}[]>}
 * API: GET /rest/api/3/issue/{key}/remotelink
 */
export async function getRemoteLinks(issueKey) {
  const links = await jiraGet(route`/rest/api/3/issue/${issueKey}/remotelink`);
  return (links || []).map((l) => ({ title: l.object?.title || '', url: l.object?.url || '' }));
}

/**
 * Add `transitions` to each issue. A failed lookup never throws: the issue
 * gets `transitionsError` instead, so one bad issue cannot sink the report.
 */
export async function attachTransitions(issues) {
  return mapLimit(issues, LIMITS.CONCURRENCY, async (issue) => {
    try {
      return { ...issue, transitions: await getTransitions(issue.key) };
    } catch (err) {
      return { ...issue, transitionsError: String(err.message || err) };
    }
  });
}

/** Add `remoteLinks` to each issue (same failure behaviour as above). */
export async function attachRemoteLinks(issues) {
  return mapLimit(issues, LIMITS.CONCURRENCY, async (issue) => {
    try {
      return { ...issue, remoteLinks: await getRemoteLinks(issue.key) };
    } catch (err) {
      return { ...issue, linksError: String(err.message || err) };
    }
  });
}
