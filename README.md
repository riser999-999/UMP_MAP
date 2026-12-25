# Ump_Map

Karte aller deutschen Baseball- und Softballspiele mit Spielort, Ergebnis und eingeteilten Umpires.

```
BSM ──(alle 2 Stunden)──▶ Supabase (Abgleich in der Datenbank) ──▶ Next.js auf Vercel ──▶ Browser
```

- Die Spieldaten kommen aus der öffentlichen Spielliste von BSM. Ein API-Key ist nicht nötig.
- Geladen werden das laufende und das folgende Jahr, frühestens die Saison 2027. Ältere Saisons sind bewusst nicht enthalten.
- Der Abgleich läuft **direkt in Supabase** (`pg_cron`), nicht in GitHub Actions. Es gibt deshalb keine GitHub Secrets und keinen Supabase Secret Key außerhalb von Supabase.
- Der Browser spricht nur mit der eigenen App, nie mit BSM oder Nominatim. Nur die Kartenkacheln kommen direkt von OpenStreetMap.

## Einrichtung

Alles geht im Browser. Supabase und Vercel sind für dieses Repo schon eingerichtet. Die Schritte brauchst du nur bei einem Neuaufbau.

### 1. Supabase

1. [supabase.com/dashboard](https://supabase.com/dashboard) → **New project**, Region Frankfurt, Tarif Free.
2. Links **SQL Editor** öffnen und die Dateien aus [`supabase/migrations`](supabase/migrations) in dieser Reihenfolge einzeln einfügen und mit **Run** ausführen:
   1. `20261225205227_init_ump_map_schema.sql`
   2. `20261225205327_schedule_ump_map_jobs.sql`
   3. `20261225205343_geocode_keep_progress_on_error.sql`
   4. `20261225215045_skip_placeholder_addresses.sql`
   5. `20261225215358_start_with_season_2027.sql`
3. Ersten Abgleich starten (dauert etwa 20 Sekunden):
   ```sql
   select private.sync_all();
   ```
4. Die Koordinaten der Plätze füllen sich danach von selbst, 20 Plätze alle 2 Minuten. Nach rund 25 Minuten sind alle durch.

### 2. GitHub

Nichts einzutragen. Falls du `SUPABASE_URL` und `SUPABASE_SECRET_KEY` schon unter **Settings → Secrets and variables → Actions** angelegt hast, kannst du sie dort löschen.

### 3. Vercel

1. [vercel.com/new](https://vercel.com/new) → dieses Repo importieren, Framework **Next.js**.
2. Unter **Settings → Environment Variables** für alle Umgebungen eintragen:

   | Name | Wert aus Supabase |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | **Project Settings → Data API** → URL |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | **Project Settings → API Keys** → Publishable key |

   Den **Secret key** hier nie eintragen.
3. **Deployments → Redeploy**. Danach löst jeder Push auf `main` ein Deployment aus.

## Betrieb

Alle SQL-Befehle laufen im Supabase **SQL Editor**.

### Läuft der Abgleich?

Die Kopfzeile der App zeigt den Datenstand. Ist er älter als 24 Stunden, wird er orange. Die letzten Läufe mit Fehlermeldung:

```sql
select * from private.sync_runs order by id desc limit 20;
```

### Abgleich von Hand starten

```sql
select private.sync_all();
```

### Abgleich anhalten und wieder einschalten

**Integrations → Cron → Jobs**: `ump-map-sync` (Spiele) und `ump-map-geocode` (Koordinaten) haben je einen Schalter.

### Wenn der Datenstand stehen bleibt

- **Projekt pausiert:** Supabase pausiert Projekte im Free-Tarif nach etwa 7 Tagen mit wenig Aktivität und schickt vorher eine E-Mail. Dann im Dashboard das Projekt öffnen und **Resume project** wählen. Die Daten bleiben erhalten, das geht bis zu einem Jahr lang.
- **Fehler „Schutz: BSM lieferte …“:** BSM hat weniger als 70 % der gespeicherten Spiele geliefert. Es wurde nichts verändert, der nächste Lauf versucht es wieder. Ist die Saison wirklich so stark geschrumpft, die Saison einmal leeren und neu laden:
  ```sql
  delete from public.matches where season = 2027;
  select private.sync_season(2027);
  ```

GitHub schaltet geplante Workflows in öffentlichen Repos nach 60 Tagen ohne Aktivität ab. Das betrifft diese App nicht, weil sie keinen Workflow benutzt. Im Tab **Actions** ist nichts einzuschalten.

### Koordinaten von Hand korrigieren

**Table Editor → fields** → Platz suchen → `lat` und `lng` eintragen und `geo_source` auf `manual` setzen. Solche Plätze überschreibt der Abgleich nie. Welche fehlen oder nur auf den Ort genau sind:

```sql
select id, name, street, postal_code, city, geo_source
from public.fields where lat is null or geo_source = 'nominatim_city' order by city;
```

Erfolglose Adressen fragt die App nach 7 Tagen erneut ab, geänderte sofort.

## Datenschutz

Umpires können minderjährig sein. Gespeichert werden nur Vorname, erster Buchstabe des Nachnamens und Lizenzstufe. Volle Nachnamen, Lizenznummern und Scorer landen weder in der Datenbank noch in Protokollen. Die Testdaten sind erfunden.

## Entwicklung

`npm ci`, dann `npm run check` (Lint, Typprüfung, Tests, Build). Die Tests führen die echten Migrationen in einem eingebetteten Postgres aus und brauchen kein Netz. Für `npm run dev` die Vorlage `.env.example` nach `.env.local` kopieren und ausfüllen.

Kartendaten: © [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright). Spieldaten: [BSM](https://bsm.baseball-softball.de).
