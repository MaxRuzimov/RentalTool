"use client"; // Error boundaries must be Client Components.

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

/**
 * Root-level error boundary. Unlike app/error.tsx (which catches errors
 * inside layout.tsx's {children} and still renders the header/footer
 * chrome), this one only fires when the root layout itself throws — a much
 * rarer case, but Next.js requires this file to exist for that case to be
 * caught at all, and because it replaces the whole document it must render
 * its own <html>/<body>.
 */
export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string };
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body>
        <div style={{ padding: "4rem 1rem", textAlign: "center" }}>
          <h1>Something went wrong</h1>
          <p>An unexpected error occurred. Please reload the page.</p>
        </div>
      </body>
    </html>
  );
}
