import React from 'react';
import { Inline, Lozenge, Stack, Strong, Text } from '@forge/react';

const VERDICT_APPEARANCE = {
  GO: 'success',
  CAUTION: 'moved',
  'NO-GO': 'removed',
  'NO-DATA': 'default',
};

const SEVERITY_APPEARANCE = { red: 'removed', amber: 'moved', green: 'success' };
const SEVERITY_LABEL = { red: 'High risk', amber: 'Watch', green: 'OK' };

/** Big coloured verdict: GO / CAUTION / NO-GO / NO-DATA. */
export const VerdictBadge = ({ verdict }) => (
  <Lozenge appearance={VERDICT_APPEARANCE[verdict] || 'default'} isBold>
    {verdict}
  </Lozenge>
);

/** One risk reason with the issues behind it. */
export const ReasonCard = ({ reason }) => (
  <Stack space="space.100">
    <Inline space="space.100" alignBlock="center">
      <Lozenge appearance={SEVERITY_APPEARANCE[reason.severity] || 'default'}>
        {SEVERITY_LABEL[reason.severity] || reason.severity}
      </Lozenge>
      <Text>
        <Strong>{`${reason.title} (${reason.count})`}</Strong>
      </Text>
    </Inline>
    {reason.note ? <Text>{reason.note}</Text> : null}
    {reason.items.map((item) => (
      <Text key={item.key}>{`${item.key}: ${item.summary} — ${item.detail}`}</Text>
    ))}
    {reason.count > reason.items.length ? <Text>{`…and ${reason.count - reason.items.length} more`}</Text> : null}
  </Stack>
);

/** The last few verdicts, newest first. */
export const HistoryList = ({ history }) => {
  if (!history || history.length === 0) return null;
  const recent = [...history].slice(-5).reverse();

  return (
    <Stack space="space.050">
      <Text>
        <Strong>Recent checks</Strong>
      </Text>
      {recent.map((h) => (
        <Text key={h.at}>{`${String(h.at).slice(0, 10)} — ${h.version}: ${h.verdict} (${h.notDone} of ${h.total} open)`}</Text>
      ))}
    </Stack>
  );
};
