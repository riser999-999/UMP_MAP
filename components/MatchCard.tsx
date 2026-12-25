import { addressLabel, timeLabel } from "@/lib/format";
import { matchState } from "@/lib/matches";
import type { Match } from "@/lib/types";

export default function MatchCard({ match, showField = false }: { match: Match; showField?: boolean }) {
  const state = matchState(match);
  const hasScore = match.homeRuns !== null && match.awayRuns !== null;
  const place = match.field
    ? [match.field.name, addressLabel(match.field)].filter(Boolean).join(", ")
    : "Kein Platz eingetragen";
  return (
    <article className={state.off ? "match off" : "match"}>
      <div className="match-head">
        <h3>
          {match.homeTeam ?? "Offen"} – {match.awayTeam ?? "Offen"}
        </h3>
        {hasScore && (
          <strong className="score">
            {match.homeRuns} : {match.awayRuns}
          </strong>
        )}
      </div>
      <p className="match-meta">
        <span>{timeLabel(match.startsAt)}</span>
        <span className={`badge ${state.tone}`} title={match.humanState ?? undefined}>
          {state.label}
        </span>
        <span>
          {match.league.sport === "softball" ? "🥎" : "⚾"} {match.league.name}
        </span>
      </p>
      {showField && <p className="match-field">📍 {place}</p>}
      {match.umpires.length > 0 ? (
        <p className="umpires">
          Umpires: {match.umpires.map((u) => (u.level ? `${u.name} (${u.level})` : u.name)).join(", ")}
        </p>
      ) : (
        <p className="umpires none">
          Noch keine Umpires eingeteilt
          {match.umpiresFrom && <span>Gestellt von: {match.umpiresFrom}</span>}
        </p>
      )}
    </article>
  );
}
