import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { bsmMatch, calls, createTestDb, resetTestDb, respond, rows, value } from "./test-db";

let db: PGlite;
beforeAll(async () => {
  db = await createTestDb();
});
beforeEach(() => resetTestDb(db));
afterAll(() => db.close());

const season = (n: number) => Array.from({ length: n }, (_, i) => bsmMatch(i + 1));
const sync = (y = 2026) => value<string>(db, "select private.sync_season($1)", [y]);
const count = () => value<number>(db, "select count(*)::int from matches");
const lastRun = async () =>
  (await rows<{ ok: boolean; error: string | null; match_count: number }>(
    db,
    "select ok, error, match_count from private.sync_runs order by id desc limit 1",
  ))[0];

describe("Kategorie", () => {
  test.each([
    ["1BLHN", "1. Bundesliga Nord", "top"],
    ["2BLHS", "2. Bundesliga Süd", "top"],
    ["BLDP", "Deutschlandpokal", "top"],
    ["BLDJ", "Jugend im Pokal", "top"], // Kürzel geht vor Name
    ["X", "Schüler Live Pitch Bayernliga (U12)", "nachwuchs"],
    ["X", "Schueler Landesliga", "nachwuchs"],
    ["X", "Jugend Verbandsliga", "nachwuchs"],
    ["X", "Junorinnenliga Softball", "nachwuchs"], // Tippfehler aus den BSM-Daten
    ["X", "Kinderliga", "nachwuchs"],
    ["X", "T-Ball Liga", "nachwuchs"],
    ["X", "TeeBall Liga", "nachwuchs"],
    ["X", "Tossball Runde", "nachwuchs"],
    ["X", "Coach Pitch", "nachwuchs"],
    ["X", "Liga U 15", "nachwuchs"],
    ["X", "Regionalliga Südost", "weitere"],
    ["X", "Softball Verbandsliga", "weitere"],
    ["RL1BLH", "Regionalliga", "weitere"], // Kürzel muss damit beginnen
    [null, "Landesliga", "weitere"],
  ])("%s / %s → %s", async (acronym, name, expected) => {
    expect(await value(db, "select private.league_category($1, $2)", [acronym, name])).toBe(expected);
  });
});

describe("Abgleich", () => {
  test("schreibt Spiele mit Spieltag in deutscher Zeit", async () => {
    await respond(db, [
      bsmMatch(1),
      bsmMatch(2, { time: "2026-06-07 23:30:00 +0000" }), // in Berlin schon der 08.06.
      bsmMatch(3, { field: null, umpire_selection: null, umpire_assignments: [], home_runs: null, away_runs: null }),
    ]);
    expect(await sync()).toBe("ok: 3");
    expect(await rows(db, "select id, match_day::text as day, field_id, umpires_from, umpires from matches order by id")).toEqual([
      { id: 1, day: "2026-06-07", field_id: 1, umpires_from: "Testheim Tigers", umpires: [{ name: "Erika M.", level: "B" }] },
      { id: 2, day: "2026-06-08", field_id: 1, umpires_from: "Testheim Tigers", umpires: [{ name: "Erika M.", level: "B" }] },
      { id: 3, day: "2026-06-07", field_id: null, umpires_from: null, umpires: [] },
    ]);
  });

  test("speichert weder volle Nachnamen noch Lizenznummern noch Scorer", async () => {
    await respond(db, season(2));
    await sync();
    const dump = JSON.stringify([
      await rows(db, "select * from matches"),
      await rows(db, "select * from leagues"),
      await rows(db, "select * from fields"),
      await rows(db, "select * from private.sync_runs"),
    ]);
    expect(dump).toContain("Erika M.");
    for (const secret of ["Musterfrau", "XX-99999", "YY-88888", "Kurt", "Beispielmann"]) expect(dump).not.toContain(secret);
  });

  test("zweiter Lauf verändert keine einzige Zeile", async () => {
    const versions = () =>
      rows(db, `select 'm' t, id, xmin::text v from matches union all select 'l', id, xmin::text from leagues
                union all select 'f', id, xmin::text from fields order by 1, 2`);
    await respond(db, season(10));
    await sync();
    const before = await versions();
    await respond(db, season(10));
    expect(await sync()).toBe("ok: 10");
    expect(await versions()).toEqual(before);
  });

  test("übernimmt Änderungen und löscht weggefallene Spiele nur in der geladenen Saison", async () => {
    await respond(db, [bsmMatch(99, { time: "2027-04-01 12:00:00 +0200" })]);
    await sync(2027);
    await respond(db, season(10));
    await sync();
    await respond(db, season(8).map((m) => (m.id === 1 ? { ...m, state: "canceled" } : m)));
    expect(await sync()).toBe("ok: 8");
    expect(await rows(db, "select id from matches where id > 8")).toEqual([{ id: 99 }]);
    expect(await value(db, "select state from matches where id = 1")).toBe("canceled");
  });
});

describe("Schutz vor Datenverlust", () => {
  beforeEach(async () => {
    await respond(db, season(10));
    await sync();
  });

  test.each([
    ["leere Antwort", 0],
    ["weniger als 70 %", 6],
  ])("%s löscht nichts und gilt als Fehler", async (_, n) => {
    const before = await rows(db, "select * from sync_status");
    await respond(db, season(n));
    expect(await sync()).toMatch(/^fehler: Schutz/);
    expect(await count()).toBe(10);
    expect(await lastRun()).toMatchObject({ ok: false, match_count: n, error: expect.stringContaining("Schutz") });
    expect(await rows(db, "select * from sync_status")).toEqual(before); // Datenstand bleibt alt
  });

  test("genau 70 % sind erlaubt", async () => {
    await respond(db, season(7));
    expect(await sync()).toBe("ok: 7");
    expect(await count()).toBe(7);
  });

  test("kaputte Antworten ändern nichts", async () => {
    for (const body of ["<html>Wartung</html>", '{"error":"x"}']) {
      await db.exec("truncate test.responses");
      await respond(db, body);
      expect(await sync()).toMatch(/^fehler: /);
      expect(await count()).toBe(10);
    }
  });

  test("bricht nach drei Fehlversuchen ab und wartet dazwischen", async () => {
    const before = await calls(db, "requests");
    for (const status of [500, 502, 503]) await respond(db, "kaputt", status);
    expect(await sync()).toBe("fehler: BSM nicht erreichbar: HTTP 503");
    expect((await calls(db, "requests")) - before).toBe(3);
    expect(await calls(db, "sleeps")).toBe(2);
    expect(await count()).toBe(10);
  });

  test("erholt sich nach einem Fehlversuch", async () => {
    await respond(db, "kaputt", 500);
    await respond(db, season(10));
    expect(await sync()).toBe("ok: 10");
  });
});

test.each([
  ["2026-12-25", [2027]], // Saison 2026 wird nicht übernommen
  ["2027-01-01", [2027, 2028]],
  ["2028-06-01", [2028, 2029]],
])("lädt am %s die Saisons %j", async (today, seasons) => {
  const found = await rows<{ s: number }>(db, "select private.seasons_to_sync($1) as s", [today]);
  expect(found.map((r) => r.s)).toEqual(seasons);
});

test("sync_all lädt alle vorgesehenen Saisons, eine leere ist kein Fehler", async () => {
  const seasons = (
    await rows<{ s: number }>(db, "select private.seasons_to_sync((now() at time zone 'Europe/Berlin')::date) as s")
  ).map((r) => r.s);
  for (let i = 0; i < seasons.length; i++) await respond(db, []);
  await db.exec("select private.sync_all()");
  expect(await rows(db, "select season, ok, match_count from private.sync_runs order by id")).toEqual(
    seasons.map((season) => ({ season, ok: true, match_count: 0 })),
  );
  expect(await rows(db, "select season from sync_status")).toEqual([]);
  const urls = (await rows<{ url: string }>(db, "select url from test.requests")).map((r) => r.url);
  expect(urls).toHaveLength(seasons.length);
  for (const url of urls) {
    expect(url).toContain("compact=true");
    expect(url).not.toMatch(/key/i);
  }
});

describe("Geokodierung", () => {
  const HIT = [{ lat: "50.1", lon: "8.2" }];
  const geocode = () => value<number>(db, "select private.geocode_pending(20)");
  const field = async (id = 1) =>
    (await rows(db, "select lat, lng, geo_source from fields where id = $1", [id]))[0];
  const requests = () => value<number>(db, "select count(*)::int from test.requests where url like '%nominatim%'");

  beforeEach(async () => {
    await respond(db, [bsmMatch(1)]);
    await sync();
    await db.exec("delete from test.sleeps");
  });

  test("nutzt die volle Adresse, begrenzt Länder und Tempo", async () => {
    await respond(db, HIT);
    expect(await geocode()).toBe(1);
    expect(await field()).toEqual({ lat: 50.1, lng: 8.2, geo_source: "nominatim" });
    const url = await value<string>(db, "select url from test.requests order by id desc limit 1");
    expect(url).toContain("countrycodes=de,at,nl,ch");
    expect(url).toContain("Teststraße+1,+12345+Testheim");
    expect(await value<number>(db, "select min(seconds) from test.sleeps")).toBeGreaterThan(1);
    expect(await geocode()).toBe(0); // schon erledigt, keine neue Anfrage
    expect(await requests()).toBe(1);
  });

  test("fällt auf PLZ und Ort zurück", async () => {
    await respond(db, []);
    await respond(db, HIT);
    await geocode();
    expect(await field()).toMatchObject({ lat: 50.1, geo_source: "nominatim_city" });
  });

  test("überschreibt manuelle Koordinaten nie, auch nicht bei neuer Adresse", async () => {
    await db.exec("update fields set lat = 1, lng = 2, geo_source = 'manual'");
    await respond(db, [bsmMatch(1, { field: { id: 1, name: "Neu", street: "Neue Str. 9", postal_code: "1", city: "Neustadt" } })]);
    await sync();
    expect(await geocode()).toBe(0);
    expect(await field()).toEqual({ lat: 1, lng: 2, geo_source: "manual" });
  });

  test("fragt geänderte Adressen neu ab", async () => {
    await respond(db, HIT);
    await geocode();
    await db.exec("update fields set street = 'Andere Straße 2'");
    await respond(db, [{ lat: "51", lon: "9" }]);
    expect(await geocode()).toBe(1);
    expect(await field()).toMatchObject({ lat: 51, lng: 9 });
  });

  test("versucht erfolglose Adressen erst nach 7 Tagen wieder", async () => {
    await respond(db, []);
    await respond(db, []);
    await geocode();
    expect(await field()).toEqual({ lat: null, lng: null, geo_source: null });
    expect(await geocode()).toBe(0);
    await db.exec("update fields set geocoded_at = now() - interval '8 days'");
    await respond(db, HIT);
    expect(await geocode()).toBe(1);
  });

  test("fragt Platzhalter-Adressen aus BSM nicht ab", async () => {
    await db.exec("update fields set street = 'n/a', postal_code = '12345', city = 'n/a'");
    expect(await geocode()).toBe(0);
    expect(await requests()).toBe(0);
  });

  test("lässt den Platz bei einer Störung offen", async () => {
    await respond(db, "Too many requests", 429);
    expect(await geocode()).toBe(0);
    expect(await value(db, "select geocoded_at from fields")).toBeNull();
  });
});

describe("Lesezugriff der App", () => {
  beforeEach(async () => {
    await respond(db, [
      bsmMatch(1),
      bsmMatch(2, { time: "2026-06-07 10:00:00 +0200" }),
      bsmMatch(3, { league: { id: 2, name: "Jugend Softball", acronym: "JS", sport: "softball_fastpitch_female", sort: 1 } }),
      bsmMatch(4, { time: "2026-06-08 10:00:00 +0200", field: null }),
    ]);
    await sync();
  });

  test("Spieltage werden in der Datenbank gezählt, auch über 1.000 Spiele", async () => {
    await respond(db, season(1500));
    await sync(2025);
    expect(await value(db, "select get_match_days()")).toEqual([
      { day: "2026-06-07", sport: "baseball", category: "weitere", count: 1500 },
    ]);
  });

  test("Spiele eines Tages nach Uhrzeit, ohne Platz als null", async () => {
    const day = await value<{ id: number }[]>(db, "select get_matches('2026-06-07')");
    expect(day.map((m) => m.id)).toEqual([2, 3, 1]);
    expect(await value(db, "select get_matches('2026-06-08')")).toMatchObject([{ id: 4, field: null }]);
    expect(await value(db, "select get_matches('2020-01-01')")).toEqual([]);
  });

  test("anon darf lesen, aber nichts schreiben oder auslösen", async () => {
    await db.exec("set role anon");
    expect(await count()).toBe(4);
    expect(await value<unknown[]>(db, "select get_match_days()")).toHaveLength(3);
    for (const sql of [
      "delete from matches",
      "update fields set lat = 0",
      "insert into sync_status values (2030, now(), 1)",
      "select * from private.sync_runs",
      "select private.sync_season(2026)",
    ]) {
      await expect(db.query(sql), sql).rejects.toThrow(/permission denied/);
    }
  });
});

test("Zeitplan: Abgleich alle zwei Stunden zu einer krummen Minute", async () => {
  expect(await value(db, "select schedule from cron.job where jobname = 'ump-map-sync'")).toBe("17 */2 * * *");
});
