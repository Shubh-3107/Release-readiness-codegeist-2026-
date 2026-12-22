import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Button,
  Heading,
  Inline,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  useProductContext,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { HistoryList, ReasonCard, VerdictBadge } from './components.jsx';

const App = () => {
  const context = useProductContext();
  const projectKey = context?.extension?.project?.key;

  const [state, setState] = useState({ loading: true, data: null, error: null });

  const load = useCallback(
    async (refresh) => {
      if (!projectKey) return; // context not ready yet; effect re-runs when it is
      setState((s) => ({ ...s, loading: true, error: null }));
      try {
        const res = await invoke('getReport', { projectKey, refresh });
        if (res && res.ok) {
          setState({ loading: false, data: res, error: null });
        } else {
          setState({ loading: false, data: null, error: (res && res.message) || 'Unknown error.' });
        }
      } catch (err) {
        console.error(err);
        setState({ loading: false, data: null, error: 'Could not reach the app backend. Please try again.' });
      }
    },
    [projectKey],
  );

  useEffect(() => {
    load(false);
  }, [load]);

  if (!projectKey || state.loading) {
    return <Spinner size="large" />;
  }

  if (state.error) {
    return (
      <Stack space="space.200">
        <SectionMessage appearance="error" title="Could not load the readiness report">
          <Text>{state.error}</Text>
        </SectionMessage>
        <Button onClick={() => load(true)}>Try again</Button>
      </Stack>
    );
  }

  const { report, history } = state.data;

  if (!report.found) {
    return (
      <Stack space="space.200">
        <SectionMessage appearance="information" title="Nothing to check yet">
          <Text>{report.message}</Text>
        </SectionMessage>
        <Button onClick={() => load(true)}>Check again</Button>
      </Stack>
    );
  }

  return (
    <Stack space="space.200">
      <Inline space="space.200" alignBlock="center">
        <Heading as="h2">{`Release ${report.version.name}`}</Heading>
        <VerdictBadge verdict={report.verdict} />
      </Inline>

      <Text>{report.headline}</Text>
      <Text>{`Checked ${new Date(report.generatedAt).toLocaleString()} · ${report.stats.done} of ${report.stats.total} issues done`}</Text>

      {report.warnings.map((w) => (
        <SectionMessage key={w} appearance="warning">
          <Text>{w}</Text>
        </SectionMessage>
      ))}

      {report.reasons.length === 0 && report.verdict !== 'NO-DATA' ? (
        <SectionMessage appearance="success" title="No risk signals found">
          <Text>Every check passed for this release.</Text>
        </SectionMessage>
      ) : null}

      {report.reasons.map((reason) => (
        <ReasonCard key={reason.id} reason={reason} />
      ))}

      <HistoryList history={history} />

      <Button appearance="primary" onClick={() => load(true)}>
        Refresh now
      </Button>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
