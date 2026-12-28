// Shared between Header and MessagesNavLink: a tappable rounded row with an
// icon on the mobile dropdown card, reverting to the original plain-text
// desktop style at `sm:` (Concept B doesn't put icons in the desktop nav, so
// they're `sm:hidden`, not just visually de-emphasized).
export const NAV_LINK_CLASS =
  "flex min-w-0 items-center gap-3 rounded-2xl px-3 py-2.5 text-zinc-600 transition-colors hover:bg-primary/5 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:text-zinc-300 sm:gap-0 sm:rounded-sm sm:px-0 sm:py-0 sm:hover:bg-transparent sm:hover:underline sm:underline-offset-2";
export const NAV_ICON_CLASS = "h-4 w-4 shrink-0 sm:hidden";
