import test from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml, groupIssues, releaseNotesTitle, renderReleaseNotes } from '../../release-readiness/src/confluence/releaseNotes.js';

const issue = (overrides = {}) => ({
  key: 'N-1',
  summary: 'Something',
  type: 'Story',
  status: 'To Do',
  isDone: false,
  resolution: null,
  ...overrides,
});
const done = (overrides = {}) => issue({ status: 'Done', isDone: true, resolution: 'Done', ...overrides });

const report = {
  found: true,
  verdict: 'CAUTION',
  version: { name: 'v2.4', releaseDate: '2026-12-20' },
  stats: { done: 3, total: 5 },
};
const NOW = Date.UTC(2026, 11, 5);

test('escapeHtml escapes markup and strips illegal control characters', () => {
  assert.equal(escapeHtml('<b>"A" & \'B\'</b>'), '&lt;b&gt;&quot;A&quot; &amp; &#39;B&#39;&lt;/b&gt;');
  assert.equal(escapeHtml('a\u0001b'), 'ab');
  assert.equal(escapeHtml(null), '');
});

test('groupIssues splits bugs, features and open; drops sub-tasks and non-delivery resolutions', () => {
  const groups = groupIssues([
    done({ key: 'N-1', type: 'Story' }),
    done({ key: 'N-2', type: 'Bug' }),
    done({ key: 'N-3', type: 'Sub-task' }),
    done({ key: 'N-4', resolution: "Won't Do" }),
    issue({ key: 'N-5' }),
    issue({ key: 'N-6', type: 'Sub-task' }),
  ]);
  assert.deepEqual(groups.features.map((i) => i.key), ['N-1']);
  assert.deepEqual(groups.bugs.map((i) => i.key), ['N-2']);
  assert.deepEqual(groups.open.map((i) => i.key), ['N-5']);
});

test('renderReleaseNotes builds all sections and escapes issue text', () => {
  const { html, counts } = renderReleaseNotes(
    report,
    [done({ key: 'N-1', summary: 'Add <export> & share' }), done({ key: 'N-2', type: 'Bug', summary: 'Fix crash' }), issue({ key: 'N-3', summary: 'Pending' })],
    { now: NOW },
  );
  assert.deepEqual(counts, { features: 1, bugs: 1, open: 1 });
  assert.match(html, /<h2>Features and improvements<\/h2>/);
  assert.match(html, /<h2>Bug fixes<\/h2>/);
  assert.match(html, /<h2>Known open items<\/h2>/);
  assert.match(html, /Add &lt;export&gt; &amp; share/);
  assert.match(html, /2026-12-20/);
  assert.match(html, /CAUTION/);
  assert.match(html, /2026-12-05/);
});

test('renderReleaseNotes omits empty sections and reports zero counts', () => {
  const { html, counts } = renderReleaseNotes(report, [issue({ key: 'N-9' })], { now: NOW });
  assert.deepEqual(counts, { features: 0, bugs: 0, open: 1 });
  assert.equal(html.includes('Features and improvements'), false);
  assert.equal(html.includes('Bug fixes'), false);
});

test('releaseNotesTitle includes the version name', () => {
  assert.equal(releaseNotesTitle(report), 'Release notes - v2.4');
}); 