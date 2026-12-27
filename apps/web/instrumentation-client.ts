// Sentry browser (client-side) config — Next.js auto-loads this file.
//
// Inert until Max sets NEXT_PUBLIC_SENTRY_DSN — see README.md "Error
// monitoring (Sentry)" for the exact setup steps. With no DSN set,
// Sentry.init() is a no-op: nothing is sent, nothing is logged.
import * as Sentry from "@sentry/nextjs";

const isProduction = process.env.NODE_ENV === "production";

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  tracesSampleRate: isProduction ? 0.1 : 1.0,
});

// Reports client-side navigation errors (App Router route transitions).
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
