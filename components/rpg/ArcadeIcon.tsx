import type { OpportunityCategory } from "@/lib/types";

const pixelPaths = {
  trophy: "M6 2h12v3h5v6h-3v2h-4v3h-3v4h5v2H6v-2h5v-4H8v-3H4v-2H1V5h5V2zm0 5H3v3h3V7zm12 0v3h3V7h-3z",
  flag: "M4 2h5v2h13v3h-3v3h-3v3H7v7h4v2H2v-2h3V4H4z",
  medal: "M7 2h10v2h3v3h2v9h-3v2h-4v4l-3-2-3 2v-4H5v-2H2V7h2V4h3V2zm1 4v2H6v6h2v2h8v-2h2V8h-2V6z",
  book: "M2 4h8l2 2 2-2h8v15h-8l-2 2-2-2H2V4zm2 2v11h6l1 1V8L9 6H4zm16 0h-5l-2 2v10l1-1h6z",
  people: "M9 2h6v6H9zM2 6h5v5H2zm15 0h5v5h-5zM8 11h8v2h2v8H6v-8h2zm-6 2h3v8H0v-6h2zm17 0h3v2h2v6h-5z",
  data: "M6 2h12v2h4v5h-4v2H6V9H2V4h4zm-4 9h4v2h12v-2h4v4h-4v2H6v-2H2zm0 6h4v2h12v-2h4v3h-4v2H6v-2H2z",
};

const linePaths = {
  compass: "M12 2 22 12 12 22 2 12Z M15 9l-2 4-4 2 2-4z",
  laptop: "M4 5h16v11H4z M4 16l-2 3h20l-2-3",
  spark: "M3 11h7V4h4v7h7v3h-7v7h-4v-7H3z",
  code: "m8 6-6 6 6 6m8-12 6 6-6 6m-3-14-2 16",
  work: "M3 7h18v13H3z M8 7V4h8v3M3 12h18m-12 0v3h6v-3",
  school: "m2 9 10-5 10 5-10 5zM6 11v6l6 3 6-3v-6",
  search: "M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-1 5 5 5",
  filter: "M3 4h18l-7 8v6l-4 2v-8z",
  arrow: "m8 5 7 7-7 7",
  external: "M13 4h7v7m0-7-9 9M10 5H4v15h15v-6",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v5l4 2",
  file: "M5 2h9l5 5v15H5zM14 2v6h5M8 12h8m-8 4h8",
  searchBars: "M3 21h18M6 17v-4m6 4V8m6 9V3",
  check: "m4 12 5 5L20 6",
  settings: "M4 7h16M4 17h16M8 4v6m8 4v6",
  calendar: "M3 6h18v15H3zM7 3v6m10-6v6M3 11h18",
  share: "M7 12l10-6m0 12L7 12m0 0a3 3 0 1 0-6 0 3 3 0 0 0 6 0Zm15-7a3 3 0 1 0-6 0 3 3 0 0 0 6 0Zm0 14a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z",
  upload: "M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6",
  download: "M12 3v13m-5-5 5 5 5-5M4 15v6h16v-6",
  trash: "M4 6h16m-13 0 1 15h8l1-15m-8 0V3h6v3",
};

export type ArcadeIconName = keyof typeof pixelPaths | keyof typeof linePaths | "cubes";

export function ArcadeIcon({ name, className = "" }: { name: ArcadeIconName; className?: string }) {
  const pixel = Object.hasOwn(pixelPaths, name);
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" className={`arcade-icon ${className}`}>
    {name === "cubes" ? <>
      <path fill="#ffdb68" d="m12 1 5 3-5 3-5-3zm-6 9 5 3-5 3-5-3zm12 0 5 3-5 3-5-3z" />
      <path fill="currentColor" d="M7 4l5 3v6l-5-3zM1 13l5 3v6l-5-3zm12 0 5 3v6l-5-3z" />
      <path fill="#b46b11" d="m12 7 5-3v6l-5 3zm-6 9 5-3v6l-5 3zm12 0 5-3v6l-5 3z" />
    </> : pixel
      ? <path fill="currentColor" fillRule="evenodd" d={pixelPaths[name as keyof typeof pixelPaths]} />
      : <path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" d={linePaths[name as keyof typeof linePaths]} />}
  </svg>;
}

const categoryIcons: Partial<Record<OpportunityCategory, ArcadeIconName>> = {
  research: "searchBars", scholarship: "school", hackathon: "code", competition: "trophy",
  internship: "work", fellowship: "medal", summer_program: "flag", public_service: "people", project: "laptop",
};

export function opportunityIcon(category: OpportunityCategory): ArcadeIconName {
  return categoryIcons[category] ?? "compass";
}
