export const DAY_MS = 24 * 60 * 60 * 1000;

/** Higher number = more serious. */
export const SEVERITY_RANK = { green: 0, amber: 1, red: 2 };

/** @returns {number|null} Median of a list of numbers, or null if empty. */
export function median(numbers) {
  if (!numbers.length) return null;
  const sorted = [...numbers].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Round to one decimal place. */
export const round1 = (n) => Math.round(n * 10) / 10;

/** @returns {'green'|'amber'|'red'} The most serious of the given severities. */
export function maxSeverity(severities) {
  return severities.reduce((worst, s) => (SEVERITY_RANK[s] > SEVERITY_RANK[worst] ? s : worst), 'green');
}

/**
 * One flagged issue inside a check result. Carries status, priority and
 * assignee so the agent can name who owns the problem.
 * @returns {{key: string, summary: string, status: string, priority: string|null, assignee: string|null, severity: string, detail: string}}
 */
export function toItem(issue, severity, detail) {
  return {
    key: issue.key,
    summary: issue.summary,
    status: issue.status,
    priority: issue.priority ?? null,
    assignee: issue.assignee ?? null,
    severity,
    detail,
  };
}

/**
 * The shape every check returns.
 * `severity` is the worst severity among `items` ('green' when there are none).
 * `note` explains coverage or baselines (optional).
 */
export function makeCheck(id, title, items, note = null) {
  return { id, title, severity: maxSeverity(items.map((i) => i.severity)), items, note };
}