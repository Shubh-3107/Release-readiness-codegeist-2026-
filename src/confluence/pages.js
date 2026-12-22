import api, { route } from '@forge/api';

/** Thrown for any non-2xx Confluence response. `status` is the HTTP status code. */
export class ConfluenceError extends Error {
  constructor(status, body) {
    super(`Confluence request failed (${status}): ${String(body).slice(0, 300)}`);
    this.name = 'ConfluenceError';
    this.status = status;
  }
}

// Confluence calls run as the person using the app: the page is created in
// their name and their space permissions apply. Set to false to run as the app
// instead (the app's own user then needs permission to add pages to the space).
const AS_USER = true;
const requester = () => (AS_USER ? api.asUser() : api.asApp());

/**
 * Look up a space's numeric id from its key.
 *
 * @param {string} spaceKey  Validated key (see errors.normalizeSpaceKey).
 * @returns {Promise<string|null>} The space id, or null if no such space is visible.
 * @throws {ConfluenceError} On a non-2xx response.
 * API: GET /wiki/api/v2/spaces?keys=...   (scope: read:space:confluence)
 */
export async function getSpaceId(spaceKey) {
  const candidates = [...new Set([spaceKey, spaceKey.toUpperCase()])];

  for (const key of candidates) {
    const res = await requester().requestConfluence(route`/wiki/api/v2/spaces?keys=${key}&limit=1`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new ConfluenceError(res.status, await res.text());

    const data = await res.json();
    const space = (data.results || []).find((s) => String(s.key).toLowerCase() === key.toLowerCase());
    if (space) return String(space.id);
  }
  return null;
}

/** Build a full page URL from the `_links` of a create-page response, if present. */
function pageUrl(page) {
  const links = page._links || {};
  if (links.base && links.webui) return `${links.base}${links.webui}`;
  return links.webui || null;
}

/**
 * Create a Confluence page. If the title already exists in the space
 * (Confluence requires unique titles), retries once with a time suffix.
 *
 * @param {{spaceId: string, title: string, html: string}} input  `html` is Confluence storage format.
 * @returns {Promise<{id: string, title: string, url: string|null}>}
 * @throws {ConfluenceError} On a non-2xx response that is not the duplicate-title case.
 * API: POST /wiki/api/v2/pages   (scope: write:page:confluence)
 */
export async function createPage({ spaceId, title, html }) {
  let pageTitle = title;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const res = await requester().requestConfluence(route`/wiki/api/v2/pages`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        spaceId,
        status: 'current',
        title: pageTitle,
        body: { representation: 'storage', value: html },
      }),
    });

    if (res.ok) {
      const page = await res.json();
      return { id: String(page.id), title: page.title, url: pageUrl(page) };
    }

    const text = await res.text();
    if (res.status === 400 && attempt === 0 && /title/i.test(text)) {
      pageTitle = `${title} (${new Date().toISOString().slice(11, 16)} UTC)`;
      continue;
    }
    throw new ConfluenceError(res.status, text);
  }

  throw new ConfluenceError(500, 'Could not create the page after retrying.');
}