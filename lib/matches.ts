import type { Field, Match } from "./types";

export type PinColor = "blue" | "yellow" | "green";

export const PIN_COLORS: Record<PinColor, string> = {
  blue: "#2563eb",
  yellow: "#eab308",
  green: "#16a34a",
};

export function pinColor(matches: Match[]): PinColor {
  if (matches.some((m) => m.league.sport === "baseball" && m.league.category === "top")) return "blue";
  if (matches.some((m) => m.league.sport === "softball")) return "yellow";
  return "green";
}

const STATES: Record<string, { label: string; tone: "neutral" | "good" | "warn" | "bad"; off?: boolean }> = {
  planned: { label: "Geplant", tone: "neutral" },
  played: { label: "Gespielt", tone: "good" },
  manually_valued: { label: "Gewertet", tone: "warn" },
  forfeit: { label: "Forfeit", tone: "warn" },
  canceled: { label: "Ausgefallen", tone: "bad", off: true },
  no_show: { label: "Nicht angetreten", tone: "bad", off: true },
  retreat: { label: "Rückzug", tone: "bad", off: true },
  exclusion: { label: "Ausschluss", tone: "bad", off: true },
};

/** `off`: Das Spiel hat nicht stattgefunden und wird optisch zurückgenommen. */
export function matchState({ state, humanState }: Pick<Match, "state" | "humanState">) {
  const known = STATES[state];
  return { label: known?.label ?? humanState ?? state, tone: known?.tone ?? "neutral", off: known?.off ?? false };
}

export interface Venue {
  field: Field;
  matches: Match[];
}

export interface Pin {
  key: string;
  lat: number;
  lng: number;
  /** Mehrere Plätze, wenn sie dieselbe Koordinate haben. Sonst wäre nur der oberste antippbar. */
  venues: Venue[];
  color: PinColor;
  allOff: boolean;
}

const byTime = (a: Match, b: Match) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id - b.id;

/** Teilt die Spiele in Pins und Spiele ohne Kartenposition auf. Es geht keines verloren. */
export function groupMatches(matches: Match[]): { pins: Pin[]; unplaced: Match[] } {
  const venues = new Map<string, Map<number, Venue>>();
  const unplaced: Match[] = [];
  for (const match of [...matches].sort(byTime)) {
    const { field } = match;
    if (!field || field.lat === null || field.lng === null) {
      unplaced.push(match);
      continue;
    }
    const key = `${field.lat},${field.lng}`;
    const atPosition = venues.get(key) ?? new Map<number, Venue>();
    venues.set(key, atPosition);
    const venue = atPosition.get(field.id) ?? { field, matches: [] };
    atPosition.set(field.id, venue);
    venue.matches.push(match);
  }
  const pins = [...venues].map(([key, atPosition]) => {
    const list = [...atPosition.values()];
    const all = list.flatMap((v) => v.matches);
    return {
      key,
      lat: list[0].field.lat!,
      lng: list[0].field.lng!,
      venues: list,
      color: pinColor(all),
      allOff: all.every((m) => matchState(m).off),
    };
  });
  return { pins, unplaced };
}
