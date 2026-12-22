import { NOTES, RULES } from '../config.js';

// Characters that are illegal in XML (Confluence storage format is XHTML).
const ILLEGAL_XML_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g;

/** Escape text for safe use inside Confluence storage-format HTML. */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(ILLEGAL_XML_CHARS, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Sort a release's issues into the three groups used on the page.
 * - delivered: done, not a sub-task, not "won't do"/duplicate/etc.
 *   split into `bugs` and `features`
 * - open: not done (and not a sub-task)
 *
 * @param {object[]} issues  Normalised issues.
 * @returns {{features: object[], bugs: object[], open: object[]}}
 */
export function groupIssues(issues) {
  const relevant = issues.filter((i) => !NOTES.EXCLUDED_TYPES.includes(i.type));

  const delivered = relevant.filter(
    (i) => i.isDone && !RULES.NON_DELIVERY_RESOLUTIONS.includes((i.resolution || '').toLowerCase()),
  );

  return {
    bugs: delivered.filter((i) => NOTES.BUG_TYPES.includes(i.type)),
    features: delivered.filter((i) => !NOTES.BUG_TYPES.includes(i.type)),
    open: relevant.filter((i) => !i.isDone),
  };
}

const listHtml = (issues) =>
  `<ul>${issues.map((i) => `<li><strong>${escapeHtml(i.key)}</strong> — ${escapeHtml(i.summary)}</li>`).join('')}</ul>`;

/** Page title. Unique per version; createPage adds a time suffix on a clash. */
export function releaseNotesTitle(report) {
  return `Release notes - ${report.version.name}`;
}

/**
 * Render the release notes page body.
 *
 * @param {object} report  From service/readiness.analyseRelease (found: true).
 * @param {object[]} issues  The release's normalised issues.
 * @param {{now?: number}} [options]  `now` in ms (injectable for tests).
 * @returns {{html: string, counts: {features: number, bugs: number, open: number}}}
 */
export function renderReleaseNotes(report, issues, { now = Date.now() } = {}) {
  const { features, bugs, open } = groupIssues(issues);
  const parts = [];

  parts.push(
    `<p><strong>Release:</strong> ${escapeHtml(report.version.name)} · ` +
      `<strong>Planned date:</strong> ${escapeHtml(report.version.releaseDate || 'not set')}</p>`,
  );
  parts.push(
    `<p><strong>Readiness when drafted:</strong> ${escapeHtml(report.verdict)} ` +
      `(${report.stats.done} of ${report.stats.total} issues done)</p>`,
  );

  if (features.length > 0) parts.push(`<h2>Features and improvements</h2>${listHtml(features)}`);
  if (bugs.length > 0) parts.push(`<h2>Bug fixes</h2>${listHtml(bugs)}`);
  if (open.length > 0) {
    parts.push(
      '<h2>Known open items</h2>' +
        '<p>These issues are assigned to this release but were not finished when these notes were drafted.</p>' +
        listHtml(open),
    );
  }

  parts.push(
    `<p><em>Drafted automatically by Release Readiness on ${escapeHtml(new Date(now).toISOString().slice(0, 10))}. ` +
      'Review and edit before sharing.</em></p>',
  );

  return { html: parts.join(''), counts: { features: features.length, bugs: bugs.length, open: open.length } };
}