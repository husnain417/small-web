/** The frame's icon set: 16 unit line drawings, coloured by the text colour around them. */
const PATHS = {
  book: "M8 3.5C6.5 2.5 4 2.5 2 3v9.5c2-.5 4.5-.5 6 .5 1.5-1 4-1 6-.5V3c-2-.5-4.5-.5-6 .5zM8 3.5V13",
  home: "M2.25 7.75 8 2.75l5.75 5M3.75 6.5v6.75H7V9.75h2v3.5h3.25V6.5",
  back: "M9.5 3.5 5 8l4.5 4.5",
  forward: "M6.5 3.5 11 8l-4.5 4.5",
  search: "M11.25 7a4.25 4.25 0 1 1-8.5 0 4.25 4.25 0 0 1 8.5 0zM10.25 10.25l3.25 3.25",
  history: "M13.75 8a5.75 5.75 0 1 1-11.5 0 5.75 5.75 0 0 1 11.5 0zM8 4.75V8l2.25 1.5",
  publish: "m3 13 .6-2.9 7.3-7.3 2.3 2.3-7.3 7.3L3 13z",
  trail:
    "M5.25 3.5a1.25 1.25 0 1 1-2.5 0 1.25 1.25 0 0 1 2.5 0zM5.25 12.5a1.25 1.25 0 1 1-2.5 0 1.25 1.25 0 0 1 2.5 0zM4 4.75v6.5M7.5 3.5h6M7.5 8h6M7.5 12.5h6",
  chevron: "m4.5 6.5 3.5 3.5 3.5-3.5",
  link: "M5 11 11 5M6 5h5v5",
  typed: "M8 3.5v9M6 3.5h4M6 12.5h4",
  arrowLeft: "M13 8H3.5M7 4 3 8l4 4",
  arrowRight: "M3 8h9.5M9 4l4 4-4 4",
  cross: "m4 4 8 8M12 4l-8 8",
  compass: "M13.75 8a5.75 5.75 0 1 1-11.5 0 5.75 5.75 0 0 1 11.5 0zM10.5 5.5 8.9 8.9 5.5 10.5 7.1 7.1z",
  filter: "M2.5 4h11M4.5 8h7M6.5 12h3",
  check: "m3.5 8.5 3 3 6-7",
  warning: "M8 2.75 14 13H2L8 2.75zM8 6.75v3M8 11.4v.1",
  info: "M13.75 8a5.75 5.75 0 1 1-11.5 0 5.75 5.75 0 0 1 11.5 0zM8 7.5v3.25M8 5.25v.1",
  trash: "M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 8.5h6l.5-8.5M6.75 7v3.5M9.25 7v3.5",
  enter: "M13 3.5V8a1.5 1.5 0 0 1-1.5 1.5H3.5M6.5 6.5l-3 3 3 3",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  size = 16,
  strokeWidth = 1.5,
  className,
}: {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className ? `flex-none ${className}` : "flex-none"}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
