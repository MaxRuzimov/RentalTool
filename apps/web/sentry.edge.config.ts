// Sentry edge-runtime config (middleware / edge routes).
//
// Inert until Max sets NEXT_PUBLIC_SENTRY_DSN — see README.md "Error
// monitoring (Sentry)" for the exact setup steps.
import * as Sentry from "@sentry/nextjs";

const isProduction = process.env.NODE_ENV === "production";

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  tracesSampleRate: isProduction ? 0.1 : 1.0,
  integrations: [Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] })],
});
