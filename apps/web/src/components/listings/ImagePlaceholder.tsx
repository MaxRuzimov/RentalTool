import { Wrench, type LucideIcon } from "lucide-react";

/**
 * No-photo placeholder — Concept B "Signal" §B.4: a full orange→navy
 * duotone wash standing in for a missing photo (not a neutral gray box),
 * with the category icon rendered flat white and large, centered. Falls
 * back to a generic wrench icon when no `icon` is passed (keeps this
 * component usable from call sites that don't have a category handy).
 * White icon on the gradient's darkest (navy) stop comfortably reads as a
 * decorative icon in both light and dark mode — verified by eye per §B.4's
 * own contrast note (decorative icon, not text, so WCAG text-contrast
 * ratios don't strictly apply).
 *
 * Callers resolve the category -> icon lookup themselves (via
 * `categoryIcon()`) and pass the already-resolved component as `icon` —
 * this component only ever renders a prop it was directly handed (same
 * pattern as `EmptyState`'s `icon` prop), never a component reference it
 * computes itself mid-render.
 */
export default function ImagePlaceholder({
  className = "",
  icon: Icon = Wrench,
  iconClassName = "h-12 w-12",
}: {
  className?: string;
  icon?: LucideIcon;
  iconClassName?: string;
}) {
  return (
    <div
      className={`flex items-center justify-center bg-gradient-to-br from-accent/90 via-accent/40 to-primary/80 ${className}`}
    >
      <Icon className={`${iconClassName} text-white/90`} strokeWidth={1.5} aria-hidden="true" />
    </div>
  );
}
