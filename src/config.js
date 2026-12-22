/**
 * Every tunable number and rule lives here, so you can adjust behaviour
 * without touching logic.
 */

/** Hard limits that keep a run inside Forge's execution-time budget. */
export const LIMITS = {
  MAX_RELEASE_ISSUES: 300, // issues loaded for one release
  DEEP_ANALYSIS_CAP: 60, // issues whose status history (changelog) we fetch
  EVIDENCE_LOOKUP_CAP: 60, // done issues whose web links we fetch
  CONCURRENCY: 8, // parallel Jira calls
  MAX_ITEMS_PER_REASON: 15, // issues listed per reason in a report
  HISTORY_LENGTH: 14, // snapshots kept for the trend list
  MAX_TRACKED_PROJECTS: 10, // projects the scheduler refreshes
};

/** Business rules used by the checks. Adjust to match your Jira setup. */
export const RULES = {
  // Link type NAMES that mean "A blocks B" (default Jira name is "Blocks").
  BLOCKING_LINK_TYPES: ['Blocks'],
  // Priority names treated as release-critical.
  CRITICAL_PRIORITIES: ['Highest', 'Blocker', 'Critical'],
  // Done issues of these types must carry at least one web link as evidence
  // (pull request, build, test report...).
  EVIDENCE_ISSUE_TYPES: ['Story', 'Task', 'Bug'],
  // Resolutions (lower case) that mean "nothing was delivered", so no evidence is expected.
  NON_DELIVERY_RESOLUTIONS: ["won't do", "won't fix", 'duplicate', 'declined', 'cannot reproduce'],
  // Status names (lower case) that always count as "done" when detecting reopens.
  DONE_STATUS_NAMES: ['done', 'closed', 'resolved'],
  // Status names that mean "waiting for someone to review or test".
  REVIEW_STATUS_PATTERN: /\b(review|qa|testing)\b/i,
  // Stuck-in-review detection:
  MIN_BASELINE_SAMPLES: 3, // finished review stints needed to trust a baseline
  STUCK_MULTIPLIER: 2, // stuck = waiting longer than 2x the team's median
  MIN_STUCK_DAYS: 1, // ...but never flag waits shorter than this
  DEFAULT_STUCK_DAYS: 3, // limit used when there is not enough history
};

/** Settings for the generated Confluence release-notes page. */
export const NOTES = {
  // Issue types left out of the notes (too granular to be useful).
  EXCLUDED_TYPES: ['Sub-task', 'Subtask'],
  // Done issues of these types go under "Bug fixes"; everything else under "Features and improvements".
  BUG_TYPES: ['Bug'],
};