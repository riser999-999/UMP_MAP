import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const MIGRATIONS = join(import.meta.dirname, "../supabase/migrations");

/**
 * Eingebettetes Postgres mit den echten Migrationen. Ersetzt wird nur, was es
 * dort nicht gibt: die Erweiterungen http und pg_cron sowie die Wartezeiten.
 * HTTP-Antworten kommen der Reihe nach aus test.responses.
 */
export async function createTestDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    grant usage on schema public to anon, authenticated;
    create schema extensions; create schema cron; create schema test;

    create table test.responses (id serial, status integer, content text);
    create table test.requests (id serial, url text);
    create table test.sleeps (id serial, seconds double precision);
    create function test.sleep(s double precision) returns void language sql as
      'insert into test.sleeps (seconds) values (s)';

    create function extensions.http_set_curlopt(text, text) returns boolean language sql as 'select true';
    create function extensions.urlencode(t text) returns text language sql as $$ select replace(t, ' ', '+') $$;
    create function extensions.http_get(u text) returns table (status integer, content text) language plpgsql as $$
    begin
      insert into test.requests (url) values (u);
      return query delete from test.responses r where r.id = (select min(id) from test.responses)
        returning r.status, r.content;
      if not found then raise exception 'keine Testantwort fuer %', u; end if;
    end $$;

    create table cron.job (jobname text primary key, schedule text, command text);
    create function cron.schedule(text, text, text) returns void language sql as
      'insert into cron.job values ($1, $2, $3)';
  `);
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
    const sql = readFileSync(join(MIGRATIONS, file), "utf8")
      .replace(/^create extension .*$/gm, "")
      .replaceAll("pg_catalog.pg_sleep(", "test.sleep(");
    await db.exec(sql);
  }
  return db;
}

/** Leert alles außer dem Schema, damit jeder Test frisch beginnt. */
export async function resetTestDb(db: PGlite) {
  await db.exec(`
    reset role;
    truncate matches, leagues, fields, sync_status, private.sync_runs restart identity cascade;
    truncate test.responses, test.requests, test.sleeps restart identity;
  `);
}

/** Zählt auch Aufrufe, deren Transaktion zurückgerollt wurde (Sequenzen bleiben stehen). */
export async function calls(db: PGlite, table: "requests" | "sleeps") {
  return value<number>(db, `select (case when is_called then last_value else 0 end)::int from test.${table}_id_seq`);
}

export async function respond(db: PGlite, content: unknown, status = 200) {
  const text = typeof content === "string" ? content : JSON.stringify(content);
  await db.query("insert into test.responses (status, content) values ($1, $2)", [status, text]);
}

export async function rows<T = Record<string, unknown>>(db: PGlite, sql: string, params: unknown[] = []) {
  return (await db.query<T>(sql, params)).rows;
}

export async function value<T>(db: PGlite, sql: string, params: unknown[] = []): Promise<T> {
  return Object.values((await rows(db, sql, params))[0])[0] as T;
}

/** Spiel in der Struktur von BSM. Alle Namen und Nummern sind erfunden. */
export function bsmMatch(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    match_id: `T${id}`,
    time: "2026-06-07 13:00:00 +0200",
    state: "played",
    human_state: "gespielt",
    home_team_name: "Testheim Tigers",
    away_team_name: "Musterstadt Mules",
    home_runs: 5,
    away_runs: 3,
    league: { id: 1, name: "Verbandsliga Baseball", acronym: "VLBB", sport: "baseball_male", human_sport: "Baseball", sort: 10 },
    field: { id: 1, name: "Testplatz", street: "Teststraße 1", postal_code: "12345", city: "Testheim" },
    umpire_selection: { type: "Club", id: 1, name: "Tigers", short_name: "Testheim Tigers" },
    umpire_assignments: [
      { license: { id: 1, level: "B", number: "XX-99999", person: { first_name: "Erika", last_name: "Musterfrau" } } },
    ],
    scorer_assignments: [
      { license: { id: 2, level: "C", number: "YY-88888", person: { first_name: "Kurt", last_name: "Beispielmann" } } },
    ],
    ...overrides,
  };
}
