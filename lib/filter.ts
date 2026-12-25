import type { Category, DayCount, Match, Sport } from "./types";

export interface Filter {
  sport: Sport | null;
  category: Category | null;
}

export const SPORTS: { value: Sport | null; label: string }[] = [
  { value: null, label: "Alle" },
  { value: "baseball", label: "⚾ Baseball" },
  { value: "softball", label: "🥎 Softball" },
];

export const CATEGORIES: { value: Category | null; label: string; param?: string }[] = [
  { value: null, label: "Alle" },
  { value: "top", label: "Bundesliga", param: "bundesliga" },
  { value: "weitere", label: "Weitere Ligen", param: "weitere" },
  { value: "nachwuchs", label: "Nachwuchs", param: "nachwuchs" },
];

export function isDay(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export function parseParams(params: URLSearchParams): Filter & { day: string | null } {
  const day = params.get("tag");
  return {
    day: isDay(day) ? day : null,
    sport: SPORTS.find((s) => s.value && s.value === params.get("sport"))?.value ?? null,
    category: CATEGORIES.find((c) => c.param && c.param === params.get("kategorie"))?.value ?? null,
  };
}

export function toQuery(day: string | null, { sport, category }: Filter): string {
  const params = new URLSearchParams();
  if (day) params.set("tag", day);
  if (sport) params.set("sport", sport);
  const param = CATEGORIES.find((c) => c.value === category)?.param;
  if (param) params.set("kategorie", param);
  const query = params.toString();
  return query ? `?${query}` : "";
}

/** Spieltage mit Anzahl, passend zum Filter und aufsteigend sortiert. */
export function countDays(rows: DayCount[], { sport, category }: Filter): { day: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if ((sport && row.sport !== sport) || (category && row.category !== category)) continue;
    counts.set(row.day, (counts.get(row.day) ?? 0) + row.count);
  }
  return [...counts].map(([day, count]) => ({ day, count })).sort((a, b) => a.day.localeCompare(b.day));
}

/** Der gewünschte Tag, sonst der nächste Spieltag danach, sonst der letzte. */
export function resolveDay(days: { day: string }[], wanted: string): string | null {
  return (days.find((d) => d.day >= wanted) ?? days.at(-1))?.day ?? null;
}

export function filterMatches(matches: Match[], { sport, category }: Filter): Match[] {
  return matches.filter(
    (m) => (!sport || m.league.sport === sport) && (!category || m.league.category === category),
  );
}
