import { Wrench } from "lucide-react";
import { categoryIcon } from "@/lib/listings/categoryIcons";

/**
 * No-photo placeholder — Concept B "Signal" §B.4: a full orange→navy
 * duotone wash standing in for a missing photo (not a neutral gray box),
 * with the category icon rendered flat white and large, centered. Falls
 * back to a generic wrench icon when no `category` is known (keeps this
 * component usable from call sites that don't have a category handy).
 * White icon on the gradient's darkest (navy) stop comfortably reads as a
 * decorative icon in both light and dark mode — verified by eye per §B.4's
 * own contrast note (decorative icon, not text, so WCAG text-contrast
 * ratios don't strictly apply).
 */
export default function ImagePlaceholder({
  className = "",
  category,
  iconClassName = "h-12 w-12",
}: {
  className?: string;
  category?: string;
  iconClassName?: string;
}) {
  const Icon = category ? categoryIcon(category) : Wrench;

  return (
    <div
      className={`flex items-center justify-center bg-gradient-to-br from-accent/90 via-accent/40 to-primary/80 ${className}`}
    >
      <Icon className={`${iconClassName} text-white/90`} strokeWidth={1.5} aria-hidden="true" />
    </div>
  );
}
