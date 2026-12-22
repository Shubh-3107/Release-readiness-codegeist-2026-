import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOverview } from '../src/service/overview.js';

const NOW = Date.UTC(2026, 11, 17);
const issues = [
  { key: 'O-1', summary: 'a', type: 'Bug', status: 'Backlog', isDone: false },
  { key: 'O-2', summary: 'b', type: 'Story', status: 'Done', isDone: true },
  { key: 'O-3', summary: 'c', type: 'Story', status: 'Done', isDone: true },
  { key: 'O-4', summary: 'd', type: 'Task', status: undefined, isDone: false },
];

test('overview: counts issues per status and lists completed ones', () => {
  const o = buildOverview(issues, { releaseDate: '2026-12-19' }, NOW);
  assert.deepEqual(o.statusBreakdown, { Backlog: 1, Done: 2, Unknown: 1 });
  assert.deepEqual(o.completed.map((i) => i.key), ['O-2', 'O-3']);
});

test('overview: days until release is positive, negative when overdue, null without a date', () => {
  assert.equal(buildOverview(issues, { releaseDate: '2026-12-19' }, NOW).daysUntilRelease, 2);
  assert.equal(buildOverview(issues, { releaseDate: '2026-12-15' }, NOW).daysUntilRelease, -2);
  assert.equal(buildOverview(issues, { releaseDate: null }, NOW).daysUntilRelease, null);
});