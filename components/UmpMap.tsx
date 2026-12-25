"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { CATEGORIES, SPORTS, countDays, filterMatches, parseParams, resolveDay, toQuery } from "@/lib/filter";
import { berlinToday, dayLabelLong } from "@/lib/format";
import { groupMatches } from "@/lib/matches";
import type { DaysResponse, Match } from "@/lib/types";
import DayBar from "./DayBar";
import Header from "./Header";
import MatchCard from "./MatchCard";
import Segmented from "./Segmented";
import { useApi } from "./useApi";

const MapView = dynamic(() => import("./MapView"), { ssr: false });

const REFRESH_AFTER_MS = 10 * 60 * 1000;
const NO_MATCHES: Match[] = [];

export default function UmpMap() {
  const searchParams = useSearchParams();
  const [initial] = useState(() => parseParams(new URLSearchParams(searchParams)));
  const [sport, setSport] = useState(initial.sport);
  const [category, setCategory] = useState(initial.category);
  const [wantedDay, setWantedDay] = useState(initial.day);
  const [now, setNow] = useState(() => Date.now());
  const today = berlinToday(new Date(now));

  const daysApi = useApi<DaysResponse>("/api/days");
  const rows = daysApi.data?.days;
  const days = useMemo(() => countDays(rows ?? [], { sport, category }), [rows, sport, category]);
  const day = resolveDay(days, wantedDay ?? today);
  const currentDay = resolveDay(days, today);

  const matchesApi = useApi<Match[]>(day ? `/api/matches?tag=${day}` : null);
  const matches = matchesApi.data ?? NO_MATCHES;
  const { pins, unplaced, total } = useMemo(() => {
    const visible = filterMatches(matches, { sport, category });
    return { ...groupMatches(visible), total: visible.length };
  }, [matches, sport, category]);

  // Tag und Filter stehen immer in der Adresse, damit sich der Link teilen lässt.
  useEffect(() => {
    if (!rows) return;
    window.history.replaceState(null, "", `/${toQuery(day ?? wantedDay, { sport, category })}`);
  }, [rows, day, wantedDay, sport, category]);

  // Bleibt die App auf dem iPhone offen, beim Zurückkehren auffrischen.
  const loadedAt = useRef(now);
  const { reload: reloadDays } = daysApi;
  const { reload: reloadMatches } = matchesApi;
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== "visible" || Date.now() - loadedAt.current < REFRESH_AFTER_MS) return;
      loadedAt.current = Date.now();
      setNow(loadedAt.current);
      reloadDays();
      reloadMatches();
    };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [reloadDays, reloadMatches]);

  let overlay: React.ReactNode = null;
  if (daysApi.failed || matchesApi.failed) {
    overlay = (
      <div className="message" role="alert">
        <p>Die Spieldaten konnten nicht geladen werden.</p>
        <button type="button" className="button" onClick={daysApi.failed ? reloadDays : reloadMatches}>
          Erneut versuchen
        </button>
      </div>
    );
  } else if (!rows) {
    overlay = <div className="message" role="status">Lade Spieltage …</div>;
  } else if (!day) {
    overlay = <div className="message" role="status">Keine Spiele für diese Auswahl.</div>;
  } else if (!matchesApi.data) {
    overlay = <div className="message" role="status">Lade Spiele …</div>;
  } else if (total === 0) {
    overlay = <div className="message" role="status">Keine Spiele am {dayLabelLong(day)}.</div>;
  } else if (pins.length === 0) {
    overlay = <div className="message" role="status">Für diese Spiele gibt es noch keine Kartenposition. Sie stehen in der Liste unten.</div>;
  }

  return (
    <div className="app">
      <Header dataAsOf={daysApi.data ? daysApi.data.dataAsOf : undefined} now={now} />
      <div className="filters">
        <Segmented label="Sport" options={SPORTS} value={sport} onChange={setSport} />
        <Segmented label="Kategorie" options={CATEGORIES} value={category} onChange={setCategory} />
      </div>
      {day && (
        <DayBar
          days={days}
          selected={day}
          today={today}
          onSelect={setWantedDay}
          onReset={day !== currentDay ? () => setWantedDay(null) : undefined}
        />
      )}
      <main className="stage">
        <MapView pins={pins} viewKey={`${day}|${sport}|${category}`} />
        {overlay && <div className="overlay">{overlay}</div>}
      </main>
      {unplaced.length > 0 && (
        <details className="unplaced">
          <summary>
            Ohne Kartenposition <span className="count">{unplaced.length}</span>
          </summary>
          <div className="unplaced-list">
            {unplaced.map((match) => (
              <MatchCard key={match.id} match={match} showField />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
