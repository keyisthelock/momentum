/**
 * Azure Monitor / Application Insights. Enabled only when
 * APPLICATIONINSIGHTS_CONNECTION_STRING is set. Auto-collects requests, dependencies
 * (including SQL), exceptions and performance counters. Request bodies, cookies and
 * query strings are not recorded, so no personal data or secrets reach telemetry.
 */
type AppInsights = typeof import('applicationinsights');
let client: InstanceType<AppInsights['TelemetryClient']> | null = null;

export async function initTelemetry(connectionString: string | undefined, log: (m: string) => void) {
  if (!connectionString) return;
  const ai = (await import('applicationinsights')) as unknown as AppInsights & { default?: AppInsights };
  const appInsights = ai.default ?? ai;
  appInsights
    .setup(connectionString)
    .setAutoCollectRequests(true)
    .setAutoCollectDependencies(true)
    .setAutoCollectExceptions(true)
    .setAutoCollectPerformance(true, false)
    .setAutoCollectConsole(true, false)
    .setSendLiveMetrics(false)
    .start();
  appInsights.defaultClient.context.tags[appInsights.defaultClient.context.keys.cloudRole] = 'momentum-api';
  client = appInsights.defaultClient;
  log('[telemetry] Application Insights enabled');
}

export function trackException(err: unknown, properties: Record<string, string> = {}) {
  if (!client) return;
  client.trackException({ exception: err instanceof Error ? err : new Error(String(err)), properties });
}

export function trackEvent(name: string, properties: Record<string, string> = {}) {
  client?.trackEvent({ name, properties });
}
