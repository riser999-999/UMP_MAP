import { dateTimeLabel, isStale } from "@/lib/format";
import { PIN_COLORS } from "@/lib/matches";

const LEGEND = [
  { color: PIN_COLORS.blue, label: "Bundesliga Baseball" },
  { color: PIN_COLORS.green, label: "Anderes Baseball" },
  { color: PIN_COLORS.yellow, label: "Softball" },
];

interface Props {
  /** undefined, solange noch nichts geladen ist */
  dataAsOf: string | null | undefined;
  now: number;
}

export default function Header({ dataAsOf, now }: Props) {
  const stale = dataAsOf !== undefined && isStale(dataAsOf, now);
  return (
    <header className="header">
      <h1>Ump_Map</h1>
      {dataAsOf !== undefined && (
        <p className={stale ? "data-as-of stale" : "data-as-of"}>
          {stale && "⚠️ Veraltet · "}Datenstand: {dataAsOf ? dateTimeLabel(dataAsOf) : "unbekannt"}
        </p>
      )}
      <ul className="legend" aria-label="Farben der Pins">
        {LEGEND.map(({ color, label }) => (
          <li key={label}>
            <span className="dot" style={{ background: color }} />
            {label}
          </li>
        ))}
      </ul>
    </header>
  );
}
