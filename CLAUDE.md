@AGENTS.md

# Ump_Map

Karte der deutschen Baseball- und Softballspiele. Oberfläche, Doku und Commits auf Deutsch. Überblick und Betrieb: `README.md`.

## Regeln

- **Kein BSM-API-Key**, nirgends. Einzige Quelle ist `matches.json` mit `compact=true`, `filters[seasons][]` und `filters[gamedays][]=any`. Andere BSM-Endpunkte brauchen einen Key, `filters[organizations]` wirkt nicht.
- **Datenschutz:** Von Umpires nur Vorname, erster Buchstabe des Nachnamens und Lizenzstufe. Nie volle Nachnamen, Lizenznummern oder Scorer speichern, loggen oder einchecken. Testdaten haben erfundene Namen. Keine echten BSM-Antworten ins Repo.
- **Schlüssel:** Der Supabase Secret Key gehört weder ins Repo noch nach Vercel. Die App liest nur mit dem Publishable Key.
- **Der Abgleich läuft in der Datenbank** (`private.sync_season`, `private.geocode_pending`, `pg_cron`), nicht in GitHub Actions. Keinen zweiten Abgleich daneben bauen.
- **Saisons:** Laufendes und folgendes Jahr, frühestens 2027 (`private.seasons_to_sync`). 2026 ist auf Wunsch nicht in der Datenbank.
- **Schutz:** Unter 70 % der bisherigen Spiele einer Saison wird nichts gelöscht und der Lauf gilt als Fehler. `geo_source = 'manual'` nie überschreiben. Nominatim höchstens 1 Anfrage pro Sekunde und nie aus dem Browser.
- **Migrationen:** Bestehende Dateien in `supabase/migrations/` nie ändern, sie sind schon ausgeführt. Änderungen kommen als neue Datei und werden mit gleichem Namen in Supabase angewendet (Projekt `rltajkzemzazomxcsjyq`). Das Projekt `Umpire_MAP_DB` nicht anfassen.
- Supabase schneidet Abfragen bei 1.000 Zeilen still ab. Deshalb liefern `get_match_days` und `get_matches` je einen JSON-Wert.
- Zeiten immer in Europe/Berlin. BSM nutzt 00:00 als Platzhalter für „Uhrzeit offen“.
- Zuerst für iPhone bauen: 390 px ohne seitliches Scrollen, Tippflächen mindestens 44 px.

## Aufbau

- `app/api/days`, `app/api/matches`: lesen aus Supabase, bei Vercel 5 Minuten zwischengespeichert
- `lib/`: reine Logik mit Tests in `tests/lib.test.ts`
- `components/UmpMap.tsx`: Zustand und URL, `MapView.tsx`: Leaflet
- `tests/sync.test.ts`: führt die echten Migrationen in PGlite aus

Vor jedem Commit: `npm run check`.
