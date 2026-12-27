// Next.js instrumentation hook — loads the right Sentry config for whichever
// runtime this server process is actually running in, and wires Server
// Component / route handler / Server Action errors into Sentry.
//
// Inert until Max sets NEXT_PUBLIC_SENTRY_DSN (see README.md).
import * as Sentry from "@sentry/nextjs";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  }

  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }
}

export const onRequestError = Sentry.captureRequestError;
