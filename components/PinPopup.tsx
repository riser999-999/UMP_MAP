import { addressLabel, navigationUrl } from "@/lib/format";
import type { Pin } from "@/lib/matches";
import MatchCard from "./MatchCard";

const isApple = () => /iPhone|iPad|Macintosh/.test(navigator.userAgent);

export default function PinPopup({ pin }: { pin: Pin }) {
  return pin.venues.map(({ field, matches }) => {
    const url = navigationUrl(field, isApple());
    return (
      <section key={field.id} className="venue">
        <div className="venue-head">
          <h2>{field.name ?? "Unbenannter Platz"}</h2>
          {url && (
            <a href={url} target="_blank" rel="noopener noreferrer">
              <span>{addressLabel(field) || "Position auf der Karte"}</span>
              <span className="route">Route ↗</span>
            </a>
          )}
          {field.geoSource === "nominatim_city" && (
            <p className="approximate">Pin zeigt nur den Ort, nicht den genauen Platz.</p>
          )}
        </div>
        {matches.map((match) => (
          <MatchCard key={match.id} match={match} />
        ))}
      </section>
    );
  });
}
