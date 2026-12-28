/**
 * Shared date-math + price-estimate formulas for the booking flow (spec
 * docs/design/m5-booking-spec.md §3.3/§11). Used by both the client-side
 * live estimate (RequestToRentForm) and server-rendered booking list rows
 * (/bookings/mine, /bookings/owner-requests) so the two never drift apart —
 * see the M5 task's explicit "don't introduce an off-by-one" warning.
 */

const MS_PER_DAY = 1000 * 60 * 60 * 24;

/**
 * Inclusive day count: `(end_date - start_date) + 1`. Dates are plain
 * `YYYY-MM-DD` strings (native `<input type="date">` value format) — parsed
 * at UTC midnight on both sides so the subtraction is never off by one due
 * to local-timezone DST shifts.
 */
export function dayCount(startDate: string, endDate: string): number {
  const start = new Date(`${startDate}T00:00:00Z`).getTime();
  const end = new Date(`${endDate}T00:00:00Z`).getTime();
  return Math.round((end - start) / MS_PER_DAY) + 1;
}

export type PriceEstimate =
  | { kind: "exact"; total: number; days: number }
  | { kind: "rounded_weeks"; total: number; days: number; weeks: number }
  | { kind: "hourly_no_total" };

/**
 * Spec §3.3's per-unit formulas, exactly:
 * - day:  price_amount × days
 * - week: price_amount × ceil(days / 7)
 * - hour: no computed total (see §3.3's justification)
 */
export function estimatePrice(priceAmount: number, priceUnit: string, days: number): PriceEstimate {
  if (priceUnit === "week") {
    const weeks = Math.ceil(days / 7);
    return { kind: "rounded_weeks", total: priceAmount * weeks, days, weeks };
  }
  if (priceUnit === "hour") {
    return { kind: "hourly_no_total" };
  }
  // "day" and any unrecognized unit fall back to the exact-day formula.
  return { kind: "exact", total: priceAmount * days, days };
}

export function formatMoney(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

export const TARGET_MARKET_TIME_ZONE = "America/Toronto";
const LOCAL_DATE_FORMAT = new Intl.DateTimeFormat("en-CA", { timeZone: TARGET_MARKET_TIME_ZONE });

/**
 * Today's date as a `YYYY-MM-DD` string, for the date inputs' `min` and for
 * server-side "start date can't be in the past" validation.
 *
 * Deliberately NOT `new Date().toISOString().slice(0, 10)` — that's always
 * UTC, and the GTA (per PROJECT_BRIEF.md's target market) is UTC-4/UTC-5.
 * Roughly 8pm–midnight local time, UTC has already rolled over to
 * tomorrow's date, which would reject a legitimate same-day booking (or
 * silently compute "today" as tomorrow) every evening. `en-CA` formats as
 * `YYYY-MM-DD` directly, so no manual zero-padding is needed. Both the
 * client (RequestToRentForm's `min` attrs) and server
 * (bookings/actions.ts's parseDates) call this same function, so they can
 * never disagree with each other.
 */
export function todayISODate(): string {
  return LOCAL_DATE_FORMAT.format(new Date());
}

/**
 * The UTC instant (epoch ms) corresponding to local midnight of `dateStr`
 * (`YYYY-MM-DD`) in `timeZone`. Used by the refund-window calculation
 * (payments-spec-phase2.md §8), which needs an actual instant to diff
 * against "now" — not just a comparable date string the way
 * `todayISODate()`'s callers need.
 *
 * `start_date`/`end_date` carry no time-of-day component in this schema, so
 * "the rental's start" is defined as local midnight of `start_date` in the
 * target market's zone — consistent with every other date comparison in
 * this codebase already being zone-aware via `TARGET_MARKET_TIME_ZONE`,
 * never a raw UTC `Date`.
 *
 * Implementation note: `asUTC` below is a *guess* — the instant that would
 * be local midnight if `dateStr` were itself a UTC date. Formatting that
 * guess back out in `timeZone` reveals how far the zone's wall clock
 * actually is from UTC at that instant (`offsetMs`), which corrects the
 * guess to the true instant. This correctly handles DST (Toronto's offset
 * is -4h or -5h depending on time of year) without hardcoding either one.
 */
function zonedMidnightUtcMs(dateStr: string, timeZone: string): number {
  const asUTC = new Date(`${dateStr}T00:00:00Z`).getTime();

  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  const parts: Record<string, string> = {};
  for (const part of fmt.formatToParts(new Date(asUTC))) {
    parts[part.type] = part.value;
  }

  const asIfUTC = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );

  const offsetMs = asIfUTC - asUTC;
  return asUTC - offsetMs;
}

/**
 * Hours from right now until local midnight (`TARGET_MARKET_TIME_ZONE`) of
 * `startDate` — can be negative if `startDate` is already in the past.
 * Used by `cancelBooking`'s refund-window check (payments-spec-phase2.md
 * §8: >= 48h full refund, < 48h 50% refund).
 */
export function hoursUntil(startDate: string): number {
  const targetMs = zonedMidnightUtcMs(startDate, TARGET_MARKET_TIME_ZONE);
  return (targetMs - Date.now()) / (1000 * 60 * 60);
}

const MONTH_DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const MONTH_DAY_YEAR = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

/**
 * Human date range for booking rows (spec §5, e.g. "Aug 12 – Aug 16, 2026").
 * Parsed at UTC midnight, same as `dayCount`, so the displayed day never
 * shifts relative to the stored `YYYY-MM-DD` value.
 */
export function formatDateRange(startDate: string, endDate: string): string {
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (startDate === endDate) {
    return MONTH_DAY_YEAR.format(start);
  }
  return `${MONTH_DAY.format(start)} – ${MONTH_DAY_YEAR.format(end)}`;
}
