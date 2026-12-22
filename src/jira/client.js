import api, { route } from '@forge/api';

const MAX_RETRIES = 2;

/** Thrown for any non-2xx Jira response. `status` is the HTTP status code. */
export class JiraError extends Error {
  constructor(status, body) {
    super(`Jira request failed (${status}): ${String(body).slice(0, 300)}`);
    this.name = 'JiraError';
    this.status = status;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * GET a Jira REST route and return the parsed JSON body.
 *
 * @param {object} path  A route built with the `route` template tag (required by Forge).
 * @param {object} [options]
 * @param {boolean} [options.asUser=false]  Call as the viewing user instead of as the app.
 * @returns {Promise<any>} Parsed JSON.
 * @throws {JiraError} On any non-2xx response (after retrying 429s).
 * API: whatever REST endpoint `path` points at, through requestJira.
 */
export async function jiraGet(path, { asUser = false } = {}) {
  const requester = asUser ? api.asUser() : api.asApp();

  for (let attempt = 0; ; attempt += 1) {
    const res = await requester.requestJira(path, {
      headers: { Accept: 'application/json' },
    });

    // Rate limited: wait as long as Jira asks, then retry a couple of times.
    if (res.status === 429 && attempt < MAX_RETRIES) {
      const waitSeconds = Number(res.headers.get('retry-after')) || 2;
      await sleep(waitSeconds * 1000);
      continue;
    }

    if (!res.ok) {
      throw new JiraError(res.status, await res.text());
    }
    return res.json();
  }
}

/**
 * Run JQL and return matching issues, following nextPageToken pagination.
 *
 * @param {string} jql
 * @param {string[]} fields  Fields to return (the enhanced search needs them listed).
 * @param {object} [options]
 * @param {number} [options.maxIssues=300]  Safety cap on how many issues are returned.
 * @returns {Promise<object[]>} Raw Jira issues, at most `maxIssues`.
 * API: GET /rest/api/3/search/jql
 */
export async function searchIssues(jql, fields, { maxIssues = 300, asUser = false } = {}) {
  const fieldList = fields.join(',');
  const issues = [];
  let token;

  while (issues.length < maxIssues) {
    const path = token
      ? route`/rest/api/3/search/jql?jql=${jql}&fields=${fieldList}&maxResults=100&nextPageToken=${token}`
      : route`/rest/api/3/search/jql?jql=${jql}&fields=${fieldList}&maxResults=100`;

    const page = await jiraGet(path, { asUser });
    issues.push(...(page.issues || []));

    if (page.isLast || !page.nextPageToken) break;
    token = page.nextPageToken;
  }

  return issues.slice(0, maxIssues);
}

/**
 * Run an async function over a list with limited parallelism.
 * Keeps the app under Jira rate limits and inside the Forge time limit.
 *
 * @param {any[]} items
 * @param {number} limit  Maximum calls in flight at once.
 * @param {(item: any, index: number) => Promise<any>} fn
 * @returns {Promise<any[]>} Results in the same order as `items`.
 */
export async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;

  async function worker() {
    while (next < items.length) {
      const i = next;
      next += 1;
      results[i] = await fn(items[i], i);
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
