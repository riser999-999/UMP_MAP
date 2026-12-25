export type Sport = "baseball" | "softball";
export type Category = "top" | "weitere" | "nachwuchs";

/** Anzahl Spiele je Tag, Sport und Kategorie (Ergebnis von get_match_days). */
export interface DayCount {
  day: string; // JJJJ-MM-TT, deutsche Zeit
  sport: Sport;
  category: Category;
  count: number;
}

export interface Field {
  id: number;
  name: string | null;
  street: string | null;
  postalCode: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  geoSource: "nominatim" | "nominatim_city" | "manual" | null;
}

/** Ein Spiel, wie get_matches es liefert. */
export interface Match {
  id: number;
  matchNo: string | null;
  season: number;
  startsAt: string;
  state: string;
  humanState: string | null;
  homeTeam: string | null;
  awayTeam: string | null;
  homeRuns: number | null;
  awayRuns: number | null;
  umpiresFrom: string | null;
  umpires: { name: string; level: string | null }[];
  league: {
    id: number;
    name: string;
    acronym: string | null;
    sport: Sport;
    humanSport: string | null;
    category: Category;
  };
  field: Field | null;
}

export interface DaysResponse {
  days: DayCount[];
  /** Zeitpunkt des letzten erfolgreichen Abgleichs (ISO) oder null. */
  dataAsOf: string | null;
}
