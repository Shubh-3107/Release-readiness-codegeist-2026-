import test from 'node:test';
import assert from 'node:assert/strict';
import { checkBlockers } from '../src/checks/blockers.js';
import { checkUnfinished } from '../src/checks/unfinished.js';
import { checkUnverified } from '../src/checks/unverified.js';
import { checkReopens } from '../src/checks/reopens.js';
import { checkStuckReview, reviewStints } from '../src/checks/stuckReview.js';
import { runChecks } from '../src/checks/index.js';
import { scoreRelease } from '../src/checks/score.js';
import { DAY_MS, median } from '../src/checks/util.js';

// ---------- fixtures ----------
const START = Date.UTC(2026, 0, 1);
const day = (n) => new Date(START + n * DAY_MS).toISOString();
const tr = (n, from, to) => ({ at: day(n), from, to, author: 'tester' });

const issue = (overrides = {}) => ({
  key: 'T-1',
  summary: 'Test issue',
  type: 'Story',
  priority: 'Medium',
  status: 'To Do',
  statusCategory: 'new',
  isDone: false,
  resolution: null,
  blockedBy: [],
  blocks: [],
  ...overrides,
});

const doneIssue = (overrides = {}) =>
  issue({ status: 'Done', statusCategory: 'done', isDone: true, resolution: 'Done', ...overrides });

// ---------- util ----------
test('median handles odd, even and empty lists', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(median([]), null);
});

// ---------- blockers ----------
test('blockers: flags an issue blocked by unfinished work', () => {
  const blocked = issue({ key: 'T-2', blockedBy: [{ key: 'T-1', status: 'To Do', isDone: false }] });
  const check = checkBlockers([blocked]);
  assert.equal(check.severity, 'red');
  assert.equal(check.items[0].key, 'T-2');
  assert.match(check.items[0].detail, /blocked by T-1/);
});

test('blockers: ignores a blocker that is already done', () => {
  const ok = issue({ blockedBy: [{ key: 'T-9', status: 'Done', isDone: true }] });
  assert.equal(checkBlockers([ok]).items.length, 0);
});

test('blockers: flags critical priority that is not done, ignores done ones', () => {
  const open = issue({ key: 'T-3', priority: 'Highest' });
  const finished = doneIssue({ key: 'T-4', priority: 'Highest' });
  const check = checkBlockers([open, finished]);
  assert.deepEqual(check.items.map((i) => i.key), ['T-3']);
});

// ---------- unfinished ----------
test('unfinished: not started is red, in progress is amber, done is ignored', () => {
  const check = checkUnfinished([
    issue({ key: 'A-1' }),
    issue({ key: 'A-2', status: 'In Progress', statusCategory: 'indeterminate' }),
    doneIssue({ key: 'A-3' }),
  ]);
  assert.equal(check.items.length, 2);
  assert.equal(check.items.find((i) => i.key === 'A-1').severity, 'red');
  assert.equal(check.items.find((i) => i.key === 'A-2').severity, 'amber');
  assert.equal(check.severity, 'red');
});

// ---------- unverified ----------
test('unverified: flags done issues with no links, skips ones with links', () => {
  const check = checkUnverified([
    doneIssue({ key: 'U-1', remoteLinks: [] }),
    doneIssue({ key: 'U-2', remoteLinks: [{ title: 'PR', url: 'https://x/pr/1' }] }),
  ]);
  assert.deepEqual(check.items.map((i) => i.key), ['U-1']);
  assert.equal(check.severity, 'amber');
});

test('unverified: does not judge issues whose links were never fetched', () => {
  const check = checkUnverified([doneIssue({ key: 'U-3' })]); // remoteLinks undefined
  assert.equal(check.items.length, 0);
});

test('unverified: ignores epics and non-delivery resolutions', () => {
  const check = checkUnverified([
    doneIssue({ key: 'U-4', type: 'Epic', remoteLinks: [] }),
    doneIssue({ key: 'U-5', resolution: "Won't Do", remoteLinks: [] }),
  ]);
  assert.equal(check.items.length, 0);
});

// ---------- reopens ----------
test('reopens: one reopen is amber, two is red, none is not flagged', () => {
  const once = doneIssue({
    key: 'R-1',
    transitions: [tr(0, 'To Do', 'In Progress'), tr(1, 'In Progress', 'Done'), tr(2, 'Done', 'In Progress'), tr(3, 'In Progress', 'Done')],
  });
  const twice = doneIssue({
    key: 'R-2',
    transitions: [tr(1, 'In Progress', 'Done'), tr(2, 'Done', 'To Do'), tr(3, 'To Do', 'Done'), tr(4, 'Done', 'To Do'), tr(5, 'To Do', 'Done')],
  });
  const clean = doneIssue({ key: 'R-3', transitions: [tr(0, 'To Do', 'In Progress'), tr(1, 'In Progress', 'Done')] });

  const check = checkReopens([once, twice, clean]);
  assert.equal(check.items.find((i) => i.key === 'R-1').severity, 'amber');
  assert.equal(check.items.find((i) => i.key === 'R-2').severity, 'red');
  assert.equal(check.items.some((i) => i.key === 'R-3'), false);
});

// ---------- stuck review ----------
test('reviewStints: measures finished stints and detects an open one', () => {
  const { completedMs, openSinceMs } = reviewStints([
    tr(0, 'To Do', 'In Progress'),
    tr(1, 'In Progress', 'In Review'),
    tr(3, 'In Review', 'In Progress'),
    tr(4, 'In Progress', 'In Review'),
  ]);
  assert.deepEqual(completedMs, [2 * DAY_MS]);
  assert.equal(openSinceMs, START + 4 * DAY_MS);
});

// Three finished 1-day reviews give a 1-day median, so the limit is 2 days.
const baselineIssues = ['B-1', 'B-2', 'B-3'].map((key) =>
  doneIssue({
    key,
    transitions: [tr(0, 'To Do', 'In Progress'), tr(1, 'In Progress', 'In Review'), tr(2, 'In Review', 'Done')],
  }),
);

test('stuckReview: flags a wait far above the team baseline', () => {
  const waiting = issue({
    key: 'S-1',
    status: 'In Review',
    statusCategory: 'indeterminate',
    transitions: [tr(0, 'To Do', 'In Progress'), tr(0, 'In Progress', 'In Review')],
  });
  const check = checkStuckReview([...baselineIssues, waiting], { now: START + 5 * DAY_MS });
  assert.deepEqual(check.items.map((i) => i.key), ['S-1']);
  assert.match(check.items[0].detail, /median review takes 1 days/);
});

test('stuckReview: does not flag a normal wait', () => {
  const fresh = issue({
    key: 'S-2',
    status: 'In Review',
    statusCategory: 'indeterminate',
    transitions: [tr(4.5, 'In Progress', 'In Review')],
  });
  const check = checkStuckReview([...baselineIssues, fresh], { now: START + 5 * DAY_MS });
  assert.equal(check.items.length, 0);
});

test('stuckReview: uses the default limit when there is no baseline', () => {
  const waiting = (key, openDay) =>
    issue({ key, status: 'In Review', statusCategory: 'indeterminate', transitions: [tr(openDay, 'In Progress', 'In Review')] });
  const check = checkStuckReview([waiting('S-3', 0), waiting('S-4', 3)], { now: START + 4 * DAY_MS });
  // default limit is 3 days: S-3 waited 4 days (flagged), S-4 waited 1 day (not)
  assert.deepEqual(check.items.map((i) => i.key), ['S-3']);
});

// ---------- score ----------
const stats = (total, done) => ({ total, percentDone: total ? Math.round((done / total) * 100) : 0 });

test('score: any red item means NO-GO', () => {
  const checks = runChecks([issue({ key: 'X-1' })]);
  const result = scoreRelease(checks, stats(1, 0));
  assert.equal(result.verdict, 'NO-GO');
  assert.equal(result.reasons[0].severity, 'red');
});

test('score: only amber items means CAUTION', () => {
  const checks = runChecks([issue({ key: 'X-2', status: 'In Progress', statusCategory: 'indeterminate' })]);
  assert.equal(scoreRelease(checks, stats(1, 0)).verdict, 'CAUTION');
});

test('score: everything done and verified means GO', () => {
  const checks = runChecks([doneIssue({ key: 'X-3', remoteLinks: [{ title: 'PR', url: 'https://x/pr/1' }] })]);
  const result = scoreRelease(checks, stats(1, 1));
  assert.equal(result.verdict, 'GO');
  assert.equal(result.reasons.length, 0);
});

test('score: an empty release is NO-DATA, not GO', () => {
  assert.equal(scoreRelease(runChecks([]), stats(0, 0)).verdict, 'NO-DATA');
});

// ---------- richer evidence ----------
test('blockers: flags an unfinished issue that is holding up other unfinished work', () => {
  const holder = issue({ key: 'H-1', blocks: [{ key: 'H-2', status: 'In Progress', isDone: false }] });
  const check = checkBlockers([holder]);
  assert.equal(check.items.length, 1);
  assert.match(check.items[0].detail, /holding up H-2/);
});

test('blockers: does not flag an issue that only blocks finished work', () => {
  const quiet = issue({ key: 'H-3', blocks: [{ key: 'H-4', status: 'Done', isDone: true }] });
  assert.equal(checkBlockers([quiet]).items.length, 0);
});

test('items carry status, priority and assignee for the agent', () => {
  const item = checkUnfinished([issue({ key: 'H-5', priority: 'High', assignee: 'Asha' })]).items[0];
  assert.equal(item.status, 'To Do');
  assert.equal(item.priority, 'High');
  assert.equal(item.assignee, 'Asha');
});