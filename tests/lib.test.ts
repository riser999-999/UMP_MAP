import { describe, expect, test } from "vitest";
import { countDays, filterMatches, isDay, parseParams, resolveDay, toQuery } from "@/lib/filter";
import { addressLabel, berlinToday, dayLabel, isStale, navigationUrl, oldestSync, timeLabel } from "@/lib/format";
import { groupMatches, matchState, pinColor } from "@/lib/matches";
import type { Category, DayCount, Field, Match, Sport } from "@/lib/types";

const field = (id: number, overrides: Partial<Field> = {}): Field => ({
  id, name: `Platz ${id}`, street: "Teststraße 1", postalCode: "12345", city: "Testheim",
  lat: 50 + id, lng: 8, geoSource: "nominatim", ...overrides,
});
const match = (id: number, sport: Sport, category: Category, overrides: Partial<Match> = {}): Match => ({
  id, matchNo: null, season: 2026, startsAt: "2026-06-07T11:00:00+00:00", state: "played", humanState: "gespielt",
  homeTeam: "A", awayTeam: "B", homeRuns: 1, awayRuns: 0, umpiresFrom: null, umpires: [],
  league: { id: 1, name: "Liga", acronym: null, sport, humanSport: null, category }, field: field(1), ...overrides,
});

describe("Filter und Tage", () => {
  const rows: DayCount[] = [
    { day: "2026-06-08", sport: "softball", category: "weitere", count: 2 },
    { day: "2026-06-07", sport: "baseball", category: "top", count: 3 },
    { day: "2026-06-07", sport: "softball", category: "weitere", count: 4 },
  ];

  test("zählt passend zum Filter und sortiert", () => {
    expect(countDays(rows, { sport: null, category: null })).toEqual([
      { day: "2026-06-07", count: 7 },
      { day: "2026-06-08", count: 2 },
    ]);
    expect(countDays(rows, { sport: "baseball", category: null })).toEqual([{ day: "2026-06-07", count: 3 }]);
    expect(countDays(rows, { sport: "baseball", category: "nachwuchs" })).toEqual([]);
  });

  test("Starttag: heute, sonst der nächste, sonst der letzte", () => {
    const days = [{ day: "2026-06-06" }, { day: "2026-06-13" }];
    expect(resolveDay(days, "2026-06-06")).toBe("2026-06-06");
    expect(resolveDay(days, "2026-06-07")).toBe("2026-06-13");
    expect(resolveDay(days, "2026-12-24")).toBe("2026-06-13");
    expect(resolveDay([], "2026-06-07")).toBeNull();
  });

  test("Adresse der Seite hin und zurück", () => {
    const query = toQuery("2026-06-07", { sport: "softball", category: "top" });
    expect(query).toBe("?tag=2026-06-07&sport=softball&kategorie=bundesliga");
    expect(parseParams(new URLSearchParams(query))).toEqual({ day: "2026-06-07", sport: "softball", category: "top" });
    expect(toQuery(null, { sport: null, category: null })).toBe("");
  });

  test("ignoriert unsinnige Parameter", () => {
    expect(parseParams(new URLSearchParams("tag=2026-02-31&sport=hockey&kategorie=x"))).toEqual({
      day: null, sport: null, category: null,
    });
    expect(isDay("2026-13-01")).toBe(false);
    expect(isDay("2026-06-07&x=1")).toBe(false);
  });

  test("filtert Spiele", () => {
    const list = [match(1, "baseball", "top"), match(2, "softball", "top"), match(3, "baseball", "weitere")];
    expect(filterMatches(list, { sport: "baseball", category: "top" }).map((m) => m.id)).toEqual([1]);
  });
});

describe("Pins", () => {
  test("Farbe: Blau vor Gelb vor Grün, Softball-Bundesliga ist gelb", () => {
    const green = match(1, "baseball", "weitere");
    const yellow = match(2, "softball", "top");
    const blue = match(3, "baseball", "top");
    expect(pinColor([green])).toBe("green");
    expect(pinColor([green, yellow])).toBe("yellow");
    expect(pinColor([green, yellow, blue])).toBe("blue");
  });

  test("verliert kein Spiel und sortiert nach Uhrzeit", () => {
    const { pins, unplaced } = groupMatches([
      match(1, "baseball", "weitere", { startsAt: "2026-06-07T14:00:00+00:00" }),
      match(2, "baseball", "weitere"),
      match(3, "baseball", "weitere", { field: null }),
      match(4, "baseball", "weitere", { field: field(2, { lat: null, lng: null }) }),
      match(5, "baseball", "weitere", { field: field(3) }),
    ]);
    expect(pins.map((p) => p.venues.map((v) => v.matches.map((m) => m.id)))).toEqual([[[2, 1]], [[5]]]);
    expect(unplaced.map((m) => m.id)).toEqual([3, 4]);
  });

  test("Plätze mit derselben Koordinate teilen sich einen Pin", () => {
    const { pins } = groupMatches([
      match(1, "baseball", "weitere"),
      match(2, "softball", "weitere", { field: field(2, { lat: 51 }) }),
    ]);
    expect(pins).toHaveLength(1);
    expect(pins[0].venues.map((v) => v.field.id)).toEqual([1, 2]);
    expect(pins[0].color).toBe("yellow");
  });

  test("nur komplett ausgefallene Plätze werden blass", () => {
    const off = match(1, "baseball", "weitere", { state: "canceled" });
    expect(groupMatches([off]).pins[0].allOff).toBe(true);
    expect(groupMatches([off, match(2, "baseball", "weitere")]).pins[0].allOff).toBe(false);
  });

  test("unbekannter Status zeigt den Text von BSM", () => {
    expect(matchState({ state: "neu", humanState: "Neuer Status" })).toEqual({ label: "Neuer Status", tone: "neutral", off: false });
  });
});

describe("Anzeige", () => {
  test("rechnet in deutscher Zeit", () => {
    expect(berlinToday(new Date("2026-06-07T22:30:00Z"))).toBe("2026-06-08");
    expect(timeLabel("2026-06-07T11:00:00+00:00")).toBe("13:00 Uhr");
    expect(timeLabel("2026-06-06T22:00:00+00:00")).toBe("Uhrzeit offen");
  });

  test("Tag mit Jahr nur, wenn es nicht das laufende ist", () => {
    expect(dayLabel("2026-06-07", "2026-12-25")).toBe("So 07.06.");
    expect(dayLabel("2027-04-04", "2026-12-25")).toBe("So 04.04.27");
  });

  test("Datenstand gilt nach 24 Stunden als veraltet", () => {
    const now = Date.parse("2026-06-08T12:00:00Z");
    expect(isStale("2026-06-07T12:00:01Z", now)).toBe(false);
    expect(isStale("2026-06-07T11:59:59Z", now)).toBe(true);
    expect(isStale(null, now)).toBe(true);
  });

  test("Datenstand: die älteste der laufenden Saisons zählt, alte Saisons nicht", () => {
    const rows = [
      { season: 2026, last_success_at: "2026-12-31T22:00:00+00:00" },
      { season: 2027, last_success_at: "2027-01-10T10:00:00+00:00" },
      { season: 2028, last_success_at: "2027-01-09T10:00:00+00:00" },
    ];
    expect(oldestSync(rows, 2027)).toBe("2027-01-09T10:00:00.000Z");
    expect(oldestSync(rows.slice(0, 1), 2027)).toBe("2026-12-31T22:00:00.000Z");
    expect(oldestSync([], 2027)).toBeNull();
  });

  test("Navigation: Adresse, bei Handkorrektur die Koordinate", () => {
    expect(addressLabel(field(1, { street: null }))).toBe("12345 Testheim");
    expect(navigationUrl(field(1), true)).toBe("https://maps.apple.com/?daddr=Teststra%C3%9Fe%201%2C%2012345%20Testheim");
    expect(navigationUrl(field(1, { geoSource: "manual" }), false)).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=51%2C8",
    );
    expect(navigationUrl(field(1, { street: null, postalCode: null, city: null }), true)).toBeNull();
  });
});
