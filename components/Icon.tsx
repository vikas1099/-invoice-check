// One small set drawn in one style, so no icon library is needed.
const PATHS = {
  check: "M5 12.5l4.5 4.5L19 7.5",
  alert: "M12 8v5 M12 16.5v.01 M10.3 4.2L2.8 17.5A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z",
  block: "M6.5 6.5l11 11 M17.5 6.5l-11 11",
  clock: "M12 7v5l3.5 2 M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z",
  copy: "M9 9h10.5v11.5H9z M15 9V3.5H4.5V15H9",
  file: "M6 3h8l4.5 4.5V21H6z M14 3v4.5h4.5",
  upload: "M12 16V5 M7 9.5L12 4.5l5 5 M4.5 15.5v4h15v-4",
  download: "M12 4.5v11 M7 11l5 5l5-5 M4.5 15.5v4h15v-4",
  inbox: "M4 13.5L6.5 5h11L20 13.5V19H4z M4 13.5h4.5l1.5 2.5h4l1.5-2.5H20",
  rupee: "M7 4.5h10 M7 9h10 M7 4.5h3.5a4.5 4.5 0 0 1 0 9H7L14.5 20",
  search: "M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13z M15.5 15.5L20 20",
  more: "M5.5 12v.01 M12 12v.01 M18.5 12v.01",
  trash: "M4.5 7h15 M9.5 7V4h5v3 M6.5 7l1 13.5h9l1-13.5",
  undo: "M8.5 5L4 9.5L8.5 14 M4 9.5h10a5.5 5.5 0 0 1 0 11h-3",
  arrow: "M5 12h14 M13 6l6 6l-6 6",
} as const;
export type IconName = keyof typeof PATHS;

export default function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === "more" ? 3 : 2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
