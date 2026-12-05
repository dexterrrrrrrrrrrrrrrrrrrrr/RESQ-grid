import { Button } from './ui/button';
export function ResponseSyncStatus({
  at,
  refreshing,
  error,
  warning,
  refresh,
}: {
  at: number | null;
  refreshing: boolean;
  error: string;
  warning: string;
  refresh: () => Promise<void>;
}) {
  return (
    <section
      className="workspace-card settings-card"
      aria-label="Response sync status"
    >
      <h2>Response connection</h2>
      <p role="status">
        {refreshing
          ? 'Checking the response network…'
          : error
            ? 'Latest update could not be confirmed.'
            : at
              ? 'Response information checked successfully.'
              : 'Waiting for the first successful sync.'}
      </p>
      <p>
        {at ? (
          <>
            Last successful sync:{' '}
            <time dateTime={new Date(at).toISOString()}>
              {new Date(at).toLocaleString()}
            </time>
            .
          </>
        ) : (
          'No response snapshot has been confirmed in this view.'
        )}{' '}
        This is a sync time; crew location and bed reports have their own update
        times.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {warning && <p role="status">{warning}</p>}
      <Button
        variant="outline"
        disabled={refreshing}
        onClick={() => void refresh()}
      >
        {refreshing ? 'Checking…' : 'Retry sync now'}
      </Button>
      <p className="input-note">
        Updates retry every 15 seconds and when you return to this page or
        regain connectivity. A lost connection does not cancel an SOS already
        saved by the server.
      </p>
    </section>
  );
}
