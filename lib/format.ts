import type { Field } from "./types";

const TIME_ZONE = "Europe/Berlin";
const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

const berlinDate = new Intl.DateTimeFormat("sv-SE", { timeZone: TIME_ZONE }); // ergibt JJJJ-MM-TT
const berlinTime = new Intl.DateTimeFormat("de-DE", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit" });
const berlinDateTime = new Intl.DateTimeFormat("de-DE", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const weekday = new Intl.DateTimeFormat("de-DE", { timeZone: "UTC", weekday: "short" });
const longDay = new Intl.DateTimeFormat("de-DE", {
  timeZone: "UTC",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

export const berlinToday = (now = new Date()) => berlinDate.format(now);

/** „So 07.06.“, in anderen Jahren „So 04.04.27“. */
export function dayLabel(day: string, today: string): string {
  const [year, month, date] = day.split("-");
  const suffix = year === today.slice(0, 4) ? "" : year.slice(2);
  return `${weekday.format(new Date(`${day}T00:00:00Z`))} ${date}.${month}.${suffix}`;
}

export const dayLabelLong = (day: string) => longDay.format(new Date(`${day}T00:00:00Z`));

/** BSM nutzt 00:00 als Platzhalter, wenn die Uhrzeit noch nicht feststeht. */
export function timeLabel(startsAt: string): string {
  const time = berlinTime.format(new Date(startsAt));
  return time === "00:00" ? "Uhrzeit offen" : `${time} Uhr`;
}

export const dateTimeLabel = (iso: string) => berlinDateTime.format(new Date(iso));

export const isStale = (dataAsOf: string | null, now: number) =>
  !dataAsOf || now - Date.parse(dataAsOf) > STALE_AFTER_MS;

/**
 * Datenstand der App: der älteste erfolgreiche Abgleich der laufend geladenen
 * Saisons (dieses Jahr und später). So fällt auch auf, wenn nur eine hängt.
 */
export function oldestSync(rows: { season: number; last_success_at: string }[], year: number): string | null {
  const active = rows.filter((r) => r.season >= year);
  const times = (active.length ? active : rows).map((r) => r.last_success_at);
  if (!times.length) return null;
  const pick = active.length ? Math.min : Math.max;
  return new Date(pick(...times.map((t) => Date.parse(t)))).toISOString();
}

export function addressLabel(field: Field): string {
  const city = [field.postalCode, field.city].filter(Boolean).join(" ");
  return [field.street?.trim(), city].filter(Boolean).join(", ");
}

/** Apple Karten auf Apple-Geräten, sonst Google Maps. */
export function navigationUrl(field: Field, apple: boolean): string | null {
  const manual = field.geoSource === "manual" && field.lat !== null && field.lng !== null;
  const target = manual ? `${field.lat},${field.lng}` : addressLabel(field);
  if (!target) return null;
  const query = encodeURIComponent(target);
  return apple
    ? `https://maps.apple.com/?daddr=${query}`
    : `https://www.google.com/maps/dir/?api=1&destination=${query}`;
}
