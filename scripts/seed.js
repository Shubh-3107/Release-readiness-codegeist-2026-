/**
 * Creates a demo release with deliberate problems in YOUR Jira site, so the
 * agent has something real to find. Runs on your computer (not in Forge).
 *
 * Requires Node 18+ (built-in fetch). Usage (macOS/Linux):
 *
 *   JIRA_BASE_URL=https://yoursite.atlassian.net \
 *   JIRA_EMAIL=you@example.com \
 *   JIRA_API_TOKEN=xxxxxxxx \
 *   SEED_PROJECT=SHIP \
 *   node scripts/seed.js
 *
 * Create the API token at https://id.atlassian.com/manage-profile/security/api-tokens
 * Use a throwaway test project: this script creates issues, links and a version.
 *
 * Your project's workflow should have the statuses: To Do, In Progress,
 * In Review, Done. The script warns (and carries on) when one is missing.
 */

const BASE = (process.env.JIRA_BASE_URL || '').replace(/\/$/, '');
const EMAIL = process.env.JIRA_EMAIL;
const TOKEN = process.env.JIRA_API_TOKEN;
const PROJECT = (process.env.SEED_PROJECT || '').toUpperCase();
const VERSION = process.env.SEED_VERSION || 'v1.0-demo';

if (!BASE || !EMAIL || !TOKEN || !PROJECT) {
  console.error('Set JIRA_BASE_URL, JIRA_EMAIL, JIRA_API_TOKEN and SEED_PROJECT, then run again.');
  process.exit(1);
}

const AUTH = Buffer.from(`${EMAIL}:${TOKEN}`).toString('base64');

// ------------------------------------------------------------------
// Jira helpers
// ------------------------------------------------------------------

async function api(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      Authorization: `Basic ${AUTH}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) {
    const err = new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 300)}`);
    err.status = res.status;
    err.body = text;
    throw err;
  }
  return text ? JSON.parse(text) : null;
}

function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function ensureVersion() {
  const project = await api('GET', `/rest/api/3/project/${PROJECT}`);
  const versions = await api('GET', `/rest/api/3/project/${PROJECT}/versions`);
  if (versions.some((v) => v.name === VERSION)) {
    console.log(`Version ${VERSION} already exists, reusing it.`);
    return;
  }
  const releaseDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  await api('POST', '/rest/api/3/version', { name: VERSION, projectId: project.id, releaseDate });
  console.log(`Created version ${VERSION} (release date ${releaseDate}).`);
}

/** Create an issue in the release. Drops fields the project rejects (e.g. priority). */
async function createIssue({ summary, type, priority }) {
  const fields = {
    project: { key: PROJECT },
    summary,
    issuetype: { name: type },
    fixVersions: [{ name: VERSION }],
  };
  if (priority) fields.priority = { name: priority };

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const created = await api('POST', '/rest/api/3/issue', { fields });
      console.log(`  created ${created.key}  ${summary}`);
      return created.key;
    } catch (err) {
      const errors = safeJson(err.body)?.errors || {};
      if (errors.priority && fields.priority) {
        console.warn('  ! priority is not available on this project; creating without it');
        delete fields.priority;
      } else if (errors.issuetype && fields.issuetype.name !== 'Task') {
        console.warn(`  ! issue type ${type} not available; using Task`);
        fields.issuetype = { name: 'Task' };
      } else {
        throw err;
      }
    }
  }
  throw new Error(`Could not create issue: ${summary}`);
}

/** Move an issue to the status with this name. Returns false (and warns) if it cannot. */
async function transitionTo(key, statusName) {
  const { transitions } = await api('GET', `/rest/api/3/issue/${key}/transitions`);
  const match = transitions.find((t) => t.to?.name.toLowerCase() === statusName.toLowerCase());
  if (!match) {
    console.warn(`  ! ${key}: no transition to "${statusName}" available`);
    return false;
  }
  await api('POST', `/rest/api/3/issue/${key}/transitions`, { transition: { id: match.id } });
  return true;
}

/** Move an issue through statuses in order. A status your workflow lacks is skipped (with a warning), not fatal. */
async function walk(key, statuses) {
  for (const status of statuses) {
    await transitionTo(key, status);
  }
}

async function addWebLink(key, title, url) {
  await api('POST', `/rest/api/3/issue/${key}/remotelink`, { object: { url, title } });
}

/**
 * Make `blockerKey` block `blockedKey`. The REST body's inward/outward naming is
 * easy to get backwards, so create it, read it back, and flip it if wrong.
 */
async function linkBlocks(blockerKey, blockedKey) {
  const create = (inward, outward) =>
    api('POST', '/rest/api/3/issueLink', {
      type: { name: 'Blocks' },
      inwardIssue: { key: inward },
      outwardIssue: { key: outward },
    });

  await create(blockedKey, blockerKey);

  const blocked = await api('GET', `/rest/api/3/issue/${blockedKey}?fields=issuelinks`);
  const links = blocked.fields.issuelinks || [];
  const correct = links.find((l) => l.type?.name === 'Blocks' && l.inwardIssue?.key === blockerKey);
  if (correct) {
    console.log(`  linked: ${blockerKey} blocks ${blockedKey}`);
    return;
  }

  const reversed = links.find((l) => l.type?.name === 'Blocks' && l.outwardIssue?.key === blockerKey);
  if (reversed) {
    await api('DELETE', `/rest/api/3/issueLink/${reversed.id}`);
    await create(blockerKey, blockedKey);
    console.log(`  linked: ${blockerKey} blocks ${blockedKey} (direction corrected)`);
    return;
  }

  console.warn(`  ! could not confirm the ${blockerKey} -> ${blockedKey} link; check it in Jira`);
}

// ------------------------------------------------------------------
// The scenario
// ------------------------------------------------------------------

async function main() {
  console.log(`Seeding ${PROJECT} / ${VERSION} on ${BASE}`);
  await ensureVersion();

  console.log('Creating issues...');
  // A: critical bug nobody has started. It also blocks B.
  const a = await createIssue({ summary: 'Payment API crashes under rate limiting', type: 'Bug', priority: 'Highest' });

  // B: in progress but blocked by A.
  const b = await createIssue({ summary: 'Checkout redesign', type: 'Story' });
  await walk(b, ['In Progress']);
  await linkBlocks(a, b);

  // C: healthy. Done, with a pull request link.
  const c = await createIssue({ summary: 'Export report to CSV', type: 'Story' });
  await walk(c, ['In Progress', 'In Review', 'Done']);
  await addWebLink(c, 'PR #42: CSV export', 'https://github.com/example/shop/pull/42');

  // D: marked done with no evidence at all.
  const d = await createIssue({ summary: 'Dark mode toggle', type: 'Story' });
  await walk(d, ['In Progress', 'Done']);

  // E: finished, reopened, finished again (has a link).
  const e = await createIssue({ summary: 'Fix login timeout', type: 'Bug' });
  await walk(e, ['In Progress', 'Done', 'To Do', 'In Progress', 'Done']);
  await addWebLink(e, 'PR #57: login timeout fix', 'https://github.com/example/shop/pull/57');

  // F: sitting in review (turns into "stuck" once it has waited long enough).
  const f = await createIssue({ summary: 'Search indexing speed-up', type: 'Story' });
  await walk(f, ['In Progress', 'In Review']);

  // G: healthy. Done, with a link.
  const g = await createIssue({ summary: 'Update onboarding docs', type: 'Task' });
  await walk(g, ['In Progress', 'Done']);
  await addWebLink(g, 'Docs build #301', 'https://ci.example.com/builds/301');

  console.log('\nDone. Expected verdict for the release: NO-GO');
  console.log(`  ${a}: critical and not started        -> blockers + unfinished`);
  console.log(`  ${b}: blocked by ${a}                  -> blockers + unfinished`);
  console.log(`  ${d}: done with no evidence link       -> done without evidence`);
  console.log(`  ${e}: reopened once                    -> reopened after done`);
  console.log(`  ${f}: in review (flagged after waiting) -> stuck in review`);
}

main().catch((err) => {
  console.error('\nSeed failed:', err.message);
  process.exit(1);
});