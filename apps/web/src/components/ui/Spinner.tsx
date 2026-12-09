/**
 * A small turning ring for a button, a field or a "loading more" row. It takes
 * the text colour around it. Under `prefers-reduced-motion` it stands still, so
 * put words beside it or pass `label` (read by a screen reader only).
 */
export function Spinner({ label, className = "h-3.5 w-3.5" }: { label?: string; className?: string }) {
  return (
    <span className={`inline-flex flex-none ${className}`}>
      <span
        aria-hidden="true"
        className="block h-full w-full rounded-full border-[1.5px] border-current/25 border-t-current motion-safe:animate-spin"
      />
      {label && <span className="sr-only">{label}</span>}
    </span>
  );
}
