// Sentry server-side (Node.js runtime) config.
//
// Inert until Max sets NEXT_PUBLIC_SENTRY_DSN — see README.md "Error
// monitoring (Sentry)" for the exact setup steps. With no DSN set,
// Sentry.init() is a no-op: nothing is sent, nothing is logged.
import * as Sentry from "@sentry/nextjs";

const isProduction = process.env.NODE_ENV === "production";

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,

  // Full traces locally so a verification run is easy to see; a modest
  // sampled rate in production to stay within a free-tier quota.
  tracesSampleRate: isProduction ? 0.1 : 1.0,

  // Send the app's own console.warn/console.error output to Sentry,
  // attached to whatever error/event they happen alongside. Limited to
  // warn/error (not log/info) since this app doesn't log verbosely and we
  // don't want routine console.log noise counted against the Sentry quota.
  integrations: [Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] })],

  // Tells the SDK this setup has been deliberately reviewed, so it stops
  // nudging coding agents to revisit this file.
  _experiments: { agentSetupComplete: true },
});
